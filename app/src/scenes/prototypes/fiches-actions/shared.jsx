// Maquette « fiches d'action » : éléments communs aux 3 variantes (page Liste des Actions, bloc charte,
// panneau « i », fenêtre « Finaliser », champs d'années, création simulée).
import React, { createContext, useContext, useEffect, useRef, useState } from "react"
import { createPortal } from "react-dom"
import toast from "react-hot-toast"
import { FiInfo } from "react-icons/fi"
import Modal from "@/components/modal"
import Select from "@/components/Select"
import Loader from "@/components/loader"
import useStore from "@/services/store"
import { FORBIDDEN_CHARACTERS_HINT, ACTION_NAME_MAX_LENGTH } from "@/utils/fileName"
import { ACTIONS, CHARTE, FICHE_BY_CODE, ficheByOfficialName } from "./data"

const ProtoContext = createContext(null)
export const useProto = () => useContext(ProtoContext)

export const getStatusLabel = (status) => {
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

// ---------- Petits éléments ----------

export function FicheIcon({ fiche, size = "md" }) {
  return (
    <span
      aria-hidden="true"
      className={`flex-none inline-flex items-center justify-center rounded-lg bg-secondary-green text-primary-green ${
        size === "lg" ? "w-12 h-12 rounded-xl" : size === "sm" ? "w-7 h-7" : "w-9 h-9"
      }`}
    >
      <span className={`${fiche.icon} ${size === "lg" ? "" : "fr-icon--sm"}`} />
    </span>
  )
}

export function CodeChip({ fiche }) {
  return <span className="inline-block px-1.5 py-0.5 rounded bg-gray-100 text-gray-600 text-[11px] font-semibold leading-none align-middle">{fiche.code}</span>
}

export function InfoButton({ fiche, className = "" }) {
  const proto = useProto()
  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation()
        proto.openFiche(fiche.code)
      }}
      aria-label={`En savoir plus sur « ${fiche.title} »`}
      title="Voir la fiche complète"
      className={`flex-none inline-flex items-center justify-center w-7 h-7 rounded-full border border-gray-300 text-gray-500 bg-white hover:border-primary-green hover:text-primary-green transition-colors ${className}`}
    >
      <FiInfo className="w-3.5 h-3.5" aria-hidden="true" />
    </button>
  )
}

function SectionLabel({ children }) {
  return <p className="text-xs font-semibold uppercase tracking-wide text-gray-500 mb-2">{children}</p>
}

export function TerrainChips({ fiche }) {
  return (
    <ul className="flex flex-wrap gap-2">
      {fiche.terrain.map((t) => (
        <li key={t} className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-full bg-green-50 border border-secondary-green text-[13px] text-slate-700 leading-tight">
          <span className="fr-icon-check-line fr-icon--xs text-primary-green" aria-hidden="true" />
          {t}
        </li>
      ))}
    </ul>
  )
}

export function FicheDetails({ fiche, compact = false }) {
  return (
    <div className={compact ? "space-y-4" : "space-y-6"}>
      <div>
        <SectionLabel>Concrètement</SectionLabel>
        <p className="text-sm text-gray-800 leading-relaxed">{fiche.concretement}</p>
      </div>
      <div>
        <SectionLabel>Exemples</SectionLabel>
        <ul className="list-disc pl-5 space-y-1 text-sm text-gray-800 leading-snug">
          {fiche.exemples.map((e) => (
            <li key={e}>{e}</li>
          ))}
        </ul>
      </div>
      <div>
        <SectionLabel>Effets possibles sur le terrain</SectionLabel>
        <TerrainChips fiche={fiche} />
      </div>
      <div>
        <SectionLabel>Ce qu’on vous demandera</SectionLabel>
        <ul className="list-disc pl-5 space-y-1 text-sm text-gray-800 leading-snug">
          {fiche.demande.map((e) => (
            <li key={e}>{e}</li>
          ))}
        </ul>
      </div>
    </div>
  )
}

// ---------- Panneau « i » (fiche complète) ----------

function FichePanel({ fiche, onClose }) {
  const closeRef = useRef(null)

  useEffect(() => {
    closeRef.current?.focus()
    // Échap ferme le panneau seulement : la fenêtre de création éventuelle reste ouverte
    const onKey = (e) => {
      if (e.key !== "Escape") return
      e.preventDefault()
      e.stopPropagation()
      onClose()
    }
    document.addEventListener("keydown", onKey, true)
    return () => document.removeEventListener("keydown", onKey, true)
  }, [])

  // Dans une fenêtre ouverte, le panneau est rendu à l'intérieur du dialogue (sinon il serait inerte)
  return createPortal(
    <div className="fixed inset-0 z-[60]">
      <div className="absolute inset-0 bg-[#D9D9D9] bg-opacity-30 backdrop-blur-sm animate-in fade-in duration-200" onClick={onClose} />
      <aside
        role="complementary"
        aria-label={`Fiche d'action : ${fiche.title}`}
        className="absolute right-0 top-0 h-full w-[480px] max-w-full bg-white shadow-2xl overflow-y-auto animate-in slide-in-from-right duration-300 ease-out"
        style={{ boxShadow: "0 0 17px 0 rgba(10, 54, 65, 0.12)" }}
      >
        <div className="p-8">
          <div className="flex items-center justify-between mb-6">
            <p className="text-sm text-gray-500">Fiche d’action</p>
            <button ref={closeRef} type="button" onClick={onClose} aria-label="Fermer la fiche" className="p-1 rounded text-gray-500 hover:text-red-500 transition-colors">
              <span className="fr-icon-close-line" aria-hidden="true" />
            </button>
          </div>
          <div className="flex items-start gap-4 mb-8">
            <FicheIcon fiche={fiche} size="lg" />
            <div>
              <h2 className="text-xl font-bold text-gray-800 leading-tight mb-2">{fiche.title}</h2>
              <p className="text-xs text-gray-500 leading-snug">
                <CodeChip fiche={fiche} /> <span className="ml-1">Intitulé officiel : {fiche.official}</span>
              </p>
            </div>
          </div>
          <FicheDetails fiche={fiche} />
          <div className="mt-8 rounded-xl bg-gray-50 border border-gray-200 p-4">
            <p className="text-sm font-semibold text-gray-800 mb-2">Ce qu’Evalud calcule pour chaque action</p>
            <ul className="text-[13px] text-gray-600 leading-relaxed list-disc pl-5">
              <li>Les émissions de gaz à effet de serre (tCO₂e)</li>
              <li>Les émissions de polluants : particules, oxydes d’azote, hydrocarbures et monoxyde de carbone</li>
              <li>L’énergie consommée (GWh)</li>
            </ul>
            <p className="text-[13px] text-gray-600 leading-relaxed mt-2">Dans les quatre situations : initiale, de référence, prévisionnelle et ex post.</p>
          </div>
        </div>
      </aside>
    </div>,
    document.querySelector('[role="dialog"]') || document.body
  )
}

// ---------- Fenêtre (vrai composant Modal) ----------

// Ne se ferme pas tant que le panneau « i » est ouvert (clic dans le panneau ou Échap)
export function ProtoModal({ isOpen, onClose, className, children }) {
  const proto = useProto()
  return (
    <Modal isOpen={isOpen} onClose={() => !proto.panelOpenRef.current && onClose()} className={className}>
      <div className="max-h-[calc(100vh-2rem)] overflow-y-auto rounded-3xl">{children}</div>
    </Modal>
  )
}

// ---------- Champs d'années, avertissement, création simulée ----------

function YearTip({ children }) {
  return (
    <span className="group/tip relative inline-flex items-center">
      <FiInfo className="w-3.5 h-3.5 text-gray-400 hover:text-primary-green" />
      <span className="pointer-events-none absolute left-1/2 top-full z-50 mt-2 w-64 -translate-x-1/2 rounded-lg bg-gray-900 px-3 py-2 text-xs font-normal leading-snug text-white text-left opacity-0 shadow-lg transition-opacity duration-150 group-hover/tip:opacity-100">
        {children}
      </span>
    </span>
  )
}

export function validateForm(form, { needLud, needInterlud }) {
  const errors = {}
  if (!form.init) errors.init = "Indiquez l’année initiale."
  else if (!/^\d{4}$/.test(form.init)) errors.init = "Saisissez une année sur 4 chiffres (ex. 2024)."
  if (!form.prev) errors.prev = "Indiquez l’année prévisionnelle."
  else if (!/^\d{4}$/.test(form.prev)) errors.prev = "Saisissez une année sur 4 chiffres (ex. 2030)."
  else if (!errors.init && parseInt(form.prev) < parseInt(form.init))
    errors.prev = `L’année prévisionnelle doit être égale ou postérieure à l’année initiale (${form.init}).`
  if (needLud && form.lud === null) errors.lud = "Indiquez si l’action est accompagnée par LUD+."
  if (needInterlud && form.interlud === null) errors.interlud = "Répondez à cette question pour continuer."
  return errors
}

export function YearsFields({ form, setForm, errors }) {
  const field = (key, label, tip, placeholder) => (
    <div>
      <label htmlFor={`year-${key}`} className="flex items-center gap-1.5 text-sm font-semibold text-gray-700 mb-2">
        {label} <span className="text-red-500">*</span>
        <YearTip>{tip}</YearTip>
      </label>
      <input
        id={`year-${key}`}
        type="text"
        inputMode="numeric"
        value={form[key]}
        onChange={(e) => setForm((prev) => ({ ...prev, [key]: e.target.value.replace(/\D/g, "").slice(0, 4) }))}
        aria-invalid={!!errors[key]}
        aria-describedby={errors[key] ? `year-${key}-error` : undefined}
        className={`input-primary w-full ${errors[key] ? "!border-red-500" : ""}`}
        placeholder={placeholder}
      />
      {errors[key] && (
        <p id={`year-${key}-error`} role="alert" className="mt-1.5 text-xs text-red-600 leading-snug">
          {errors[key]}
        </p>
      )}
    </div>
  )
  return (
    <div className="grid grid-cols-2 gap-4">
      {field("init", "Année initiale", "Année de référence à partir de laquelle l'action est suivie (état des lieux de départ).", "ex. 2024")}
      {field("prev", "Année prévisionnelle", "Année cible visée pour la mise en œuvre de l'action et l'atteinte des objectifs prévus.", "ex. 2030")}
    </div>
  )
}

export function YearsWarning() {
  return (
    <div className="flex items-start gap-2 rounded-lg bg-amber-50 border border-amber-200 px-3 py-2.5 text-xs text-amber-800 leading-snug">
      <span className="fr-icon-warning-line fr-icon--sm flex-none" aria-hidden="true" />
      <span>Les deux années ne pourront plus être modifiées après la création : elles servent à préparer les calculs.</span>
    </div>
  )
}

function RadioYesNo({ name, value, onChange }) {
  return (
    <div className="flex gap-6">
      {[
        [true, "Oui"],
        [false, "Non"]
      ].map(([v, label]) => (
        <label key={label} className="flex items-center gap-2 cursor-pointer">
          <input
            type="radio"
            name={name}
            checked={value === v}
            onChange={() => onChange(v)}
            className="w-4 h-4 text-[#2DAC6A] border-gray-300 focus:ring-[#2DAC6A]"
          />
          <span className="text-sm text-gray-700">{label}</span>
        </label>
      ))}
    </div>
  )
}

export function LudField({ form, setForm, errors }) {
  return (
    <div>
      <p className="text-sm font-semibold text-gray-700 mb-3">
        Action accompagnée par LUD+ <span className="text-red-500">*</span>
      </p>
      <RadioYesNo name="lud" value={form.lud} onChange={(v) => setForm((prev) => ({ ...prev, lud: v }))} />
      {errors.lud && <p role="alert" className="mt-1.5 text-xs text-red-600">{errors.lud}</p>}
    </div>
  )
}

// Suite du formulaire de création actuel de l'app (question InTerLUD+, nom personnalisé, fiche brouillon)
export function ExistingFormFields({ form, setForm, errors, compact = false }) {
  return (
    <>
      <div>
        <p className={`text-sm font-semibold text-gray-700 leading-snug ${compact ? "mb-2" : "mb-3"}`}>
          La mise en œuvre avait-elle commencé en amont de l'engagement de votre territoire dans la démarche InTerLUD+ ? <span className="text-red-500">*</span>
        </p>
        <RadioYesNo name="startedBeforeInterlud" value={form.interlud} onChange={(v) => setForm((prev) => ({ ...prev, interlud: v }))} />
        {errors.interlud && <p role="alert" className="mt-1.5 text-xs text-red-600">{errors.interlud}</p>}
      </div>
      <div>
        <label htmlFor="custom-name" className="block text-sm font-semibold text-gray-700 mb-2">
          Nom personnalisé (optionnel)
        </label>
        <input
          id="custom-name"
          type="text"
          placeholder="Entrez un nom personnalisé"
          value={form.name}
          onChange={(e) => setForm((prev) => ({ ...prev, name: e.target.value }))}
          maxLength={ACTION_NAME_MAX_LENGTH}
          className={`w-full px-4 ${compact ? "py-2.5" : "py-3"} text-sm border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-green focus:border-transparent transition-all`}
        />
        {!compact && <p className="mt-1 text-xs text-gray-500">{FORBIDDEN_CHARACTERS_HINT}</p>}
      </div>
      <label className="flex items-start gap-3 cursor-pointer">
        <input
          type="checkbox"
          checked={form.draft}
          onChange={(e) => setForm((prev) => ({ ...prev, draft: e.target.checked }))}
          className="mt-0.5 w-4 h-4 rounded border-gray-300 text-primary-green focus:ring-primary-green cursor-pointer"
        />
        <span className="text-sm text-gray-700">
          <span className="font-semibold">Fiche brouillon / test</span>
          <span className="block text-xs text-gray-500 mt-1">Exclue des calculs globaux de la collectivité. Modifiable ensuite dans les réglages de l'action.</span>
        </span>
      </label>
    </>
  )
}

export const emptyForm = () => ({ init: "", prev: "", lud: null, interlud: null, name: "", draft: false })

// Écran de chargement de la vraie fenêtre de création
export function CreatingView() {
  return (
    <div className="flex flex-col items-center justify-center py-10 gap-5">
      <div className="relative w-16 h-16">
        <div className="absolute inset-0 rounded-full border-4 border-gray-200"></div>
        <div className="absolute inset-0 rounded-full border-4 border-primary-green border-t-transparent animate-spin"></div>
      </div>
      <div className="text-center">
        <p className="text-lg font-semibold text-gray-800 mb-1">Création en cours...</p>
        <p className="text-sm text-gray-500 mb-3">Préparation des fichiers des indicateurs</p>
        <p className="text-xs text-gray-400">Cette opération peut prendre plusieurs minutes</p>
      </div>
    </div>
  )
}

// Création simulée : ~1,5 s de chargement, puis l'action rejoint la liste
export function useSimulatedCreate(onCreated) {
  const [creating, setCreating] = useState(false)
  const create = (action) => {
    setCreating(true)
    setTimeout(() => {
      setCreating(false)
      onCreated(action)
    }, 1500)
  }
  return [creating, create]
}

export function ModalFooter({ onCancel, onSubmit, label = "Créer l’action" }) {
  return (
    <div className="flex items-center justify-between pt-2">
      <button type="button" onClick={onCancel} className="px-2 py-2 text-sm text-gray-600 hover:text-gray-900">
        Annuler
      </button>
      <button type="button" onClick={onSubmit} className="button-primary">
        {label}
      </button>
    </div>
  )
}

// Résumé du type d'action choisi (Finaliser, Info à la demande, Par objectif)
export function ChosenTypeBox({ fiche, caption, onChange }) {
  return (
    <div className="rounded-xl border border-secondary-green bg-green-50 p-4">
      <div className="flex items-start gap-3">
        <FicheIcon fiche={fiche} />
        <div className="flex-1 min-w-0">
          <p className="text-sm font-bold text-gray-800 leading-snug">{fiche.title}</p>
          <p className="text-xs text-gray-500 mt-1 leading-snug">
            <CodeChip fiche={fiche} /> <span className="ml-1">{caption}</span>
          </p>
          <p className="text-[13px] text-gray-700 leading-relaxed mt-2">{fiche.concretement}</p>
        </div>
        <div className="flex flex-col items-end gap-2">
          <InfoButton fiche={fiche} />
          {onChange && (
            <button type="button" onClick={onChange} className="text-xs font-semibold text-primary-green hover:underline underline-offset-4 whitespace-nowrap mt-1">
              Changer
            </button>
          )}
        </div>
      </div>
    </div>
  )
}

// ---------- « Finaliser » (identique dans les 3 variantes) ----------

function FinaliserModal({ item, onClose, onCreated }) {
  const [form, setForm] = useState(emptyForm())
  const [errors, setErrors] = useState({})
  const [creating, create] = useSimulatedCreate(onCreated)
  const fiche = item && FICHE_BY_CODE[item.fiche]

  useEffect(() => {
    setForm(emptyForm())
    setErrors({})
  }, [item])

  const submit = () => {
    const errs = validateForm(form, { needLud: item.lud === null })
    setErrors(errs)
    if (Object.keys(errs).length) return
    create({ name: item.name, fiche, status: item.status, year_init: form.init, year_prev: form.prev, charte: item.name })
  }

  return (
    <ProtoModal isOpen={!!item} onClose={() => !creating && onClose()} className="max-w-xl">
      {item && (
        <div className="p-8">
          <h2 className="text-2xl font-bold text-gray-800 mb-3 pr-8">Finaliser une action de votre charte</h2>
          <p className="text-sm text-gray-600 italic leading-snug mb-6">
            {item.name} <span className="not-italic ml-1 inline-block px-2 py-0.5 text-xs font-semibold rounded-full bg-gray-100 text-gray-700">{getStatusLabel(item.status)}</span>
          </p>
          {creating ? (
            <CreatingView />
          ) : (
            <div className="space-y-6">
              <ChosenTypeBox fiche={fiche} caption="Type d’action associé par votre charte" />
              {item.lud === null && <LudField form={form} setForm={setForm} errors={errors} />}
              <YearsFields form={form} setForm={setForm} errors={errors} />
              <YearsWarning />
              <ModalFooter onCancel={onClose} onSubmit={submit} />
            </div>
          )}
        </div>
      )}
    </ProtoModal>
  )
}

// ---------- Bloc « Actions de votre charte à finaliser » ----------

function CharteBlock({ finalized, onFinalize }) {
  const [showOthers, setShowOthers] = useState(false)
  const todo = CHARTE.filter((c) => c.fiche && !finalized.includes(c.name))
  const others = CHARTE.filter((c) => !c.fiche)
  if (!todo.length && !others.length) return null
  return (
    <section className="card-shadow !p-6 mb-10" aria-labelledby="charte-title">
      <div className="flex items-center gap-2 mb-2">
        <h2 id="charte-title" className="text-xl font-bold text-gray-800">
          Actions de votre charte à finaliser
        </h2>
        <span className="inline-flex items-center justify-center min-w-[22px] h-[22px] px-1.5 rounded-full bg-primary-green text-white text-xs font-semibold">{todo.length}</span>
      </div>
      <p className="text-sm text-gray-500 mb-5 leading-snug">Elles viennent de la charte de votre territoire. Il ne reste qu’à saisir deux années pour les créer.</p>
      {todo.length > 0 && (
        <table className="w-full">
          <thead className="bg-gray-100">
            <tr>
              <th className="px-4 py-3 text-left text-sm font-semibold text-gray-700 w-[34%] rounded-l-lg">Type d’action</th>
              <th className="px-4 py-3 text-left text-sm font-semibold text-gray-700">Action de votre charte</th>
              <th className="px-4 py-3 text-left text-sm font-semibold text-gray-700 w-28">Statut</th>
              <th className="px-4 py-3 w-36 rounded-r-lg"><span className="sr-only">Finaliser</span></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-200">
            {todo.map((item) => (
              <tr key={item.name}>
                <td className="px-4 py-3">
                  <div className="flex items-center gap-3">
                    <FicheIcon fiche={FICHE_BY_CODE[item.fiche]} size="sm" />
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-gray-800 leading-snug">{FICHE_BY_CODE[item.fiche].title}</p>
                      <p className="mt-1"><CodeChip fiche={FICHE_BY_CODE[item.fiche]} /></p>
                    </div>
                    <InfoButton fiche={FICHE_BY_CODE[item.fiche]} className="ml-1" />
                  </div>
                </td>
                <td className="px-4 py-3 text-sm text-gray-700 italic leading-snug">{item.name}</td>
                <td className="px-4 py-3 text-sm text-gray-600">{getStatusLabel(item.status)}</td>
                <td className="px-4 py-3 text-right">
                  <button
                    type="button"
                    onClick={() => onFinalize(item)}
                    className="px-4 py-2 rounded-lg border-2 border-primary-green text-primary-green text-sm font-semibold hover:bg-green-50 transition-colors"
                  >
                    Finaliser
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {others.length > 0 && (
        <div className="mt-4">
          <button
            type="button"
            onClick={() => setShowOthers(!showOthers)}
            aria-expanded={showOthers}
            className="inline-flex items-center gap-1 text-sm text-gray-600 hover:text-gray-900 px-1 py-1"
          >
            <span className={`fr-icon-arrow-right-s-line fr-icon--sm transition-transform duration-200 ${showOthers ? "rotate-90" : ""}`} aria-hidden="true" />
            {others.length} autres actions de la charte, non quantifiables
          </button>
          {showOthers && (
            <ul className="mt-2 divide-y divide-gray-100 border-t border-gray-100">
              {others.map((item) => (
                <li key={item.name} className="flex items-center gap-4 px-4 py-2.5">
                  <span className="flex-1 text-sm text-gray-600 italic leading-snug">{item.name}</span>
                  <span className="text-xs text-gray-400 whitespace-nowrap">Action non quantifiable</span>
                  <span className="text-sm text-gray-500 w-24 text-right">{getStatusLabel(item.status)}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  )
}

// ---------- Page « Liste des Actions » ----------

export function ListePage({ NewActionModal }) {
  const { collectivity } = useStore()
  const [filters, setFilters] = useState({ pilote: "", budget_min: "", budget_max: "" })
  const [created, setCreated] = useState([])
  const [finalized, setFinalized] = useState([])
  const [finalizeItem, setFinalizeItem] = useState(null)
  const [isModalOpen, setIsModalOpen] = useState(false)
  const [panelCode, setPanelCode] = useState(null)
  const [highlight, setHighlight] = useState(null)
  const panelOpenRef = useRef(false)

  // Mis à jour après le rendu : pendant l'événement qui ferme le panneau, la fenêtre le croit encore ouvert
  useEffect(() => {
    panelOpenRef.current = !!panelCode
  }, [panelCode])

  // Filtres appliqués localement aux actions fictives
  const actions = ACTIONS.filter(
    (a) =>
      (!filters.pilote || a.pilote === filters.pilote) &&
      (filters.budget_min === "" || a.budget_costs >= Number(filters.budget_min)) &&
      (filters.budget_max === "" || a.budget_costs <= Number(filters.budget_max))
  )

  if (!collectivity) return <Loader />

  const onCreated = (action) => {
    const row = {
      _id: `proto-${Date.now()}`,
      name: action.name,
      action_parent_name: action.fiche.official,
      status: action.status,
      is_draft: action.draft
    }
    setCreated((prev) => [...prev, row])
    if (action.charte) {
      setFinalizeItem(null)
      setFinalized((prev) => [...prev, action.charte])
    } else setIsModalOpen(false)
    setHighlight(row._id)
    setTimeout(() => setHighlight(null), 2500)
    toast.success(`Action créée : ${action.name}`)
  }

  return (
    <ProtoContext.Provider value={{ openFiche: setPanelCode, panelOpenRef }}>
      <div className="p-8">
        <div className="flex justify-between items-center mb-6">
          <h1 className="text-3xl font-bold">Liste des Actions</h1>
          <div className="flex gap-3">
            <button
              type="button"
              className="px-4 py-2 rounded-lg border-2 border-primary-green text-primary-green text-sm font-semibold hover:bg-green-50 transition-colors"
            >
              Comparer
            </button>
            <button type="button" onClick={() => setIsModalOpen(true)} className="button-primary">
              Ajouter
            </button>
          </div>
        </div>

        <CharteBlock finalized={finalized} onFinalize={setFinalizeItem} />

        <h2 className="text-xl font-bold text-gray-800 mb-4">Vos actions</h2>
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
                { value: "autres", label: "Autres" }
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
            {Object.entries(
              [...actions, ...created].reduce((groups, action) => {
                const parent = action.action_parent_name || "Autre"
                if (!groups[parent]) groups[parent] = []
                groups[parent].push(action)
                return groups
              }, {})
            ).flatMap(([parentName, children]) => [
              <tr key={parentName} className="bg-gray-50">
                <td colSpan={8} className="px-6 py-3">
                  {ficheByOfficialName(parentName) ? (
                    <div className="flex items-center gap-3">
                      <FicheIcon fiche={ficheByOfficialName(parentName)} size="sm" />
                      <span className="text-sm font-bold text-gray-800">{ficheByOfficialName(parentName).title}</span>
                      <CodeChip fiche={ficheByOfficialName(parentName)} />
                      <span className="text-xs text-gray-500">{parentName}</span>
                      <InfoButton fiche={ficheByOfficialName(parentName)} />
                    </div>
                  ) : (
                    <span className="text-sm font-bold text-gray-800">{parentName}</span>
                  )}
                </td>
              </tr>,
              ...children.map((action) => (
                <tr key={action._id} className={`transition-colors duration-700 ${highlight === action._id ? "bg-green-50" : "hover:bg-gray-50"}`}>
                  <td className="pl-12 pr-6 py-4 text-sm font-medium text-gray-900 leading-snug">
                    {action.name}
                    {action.is_draft ? <span className="ml-2 px-2 py-0.5 text-xs font-semibold rounded-full bg-amber-100 text-amber-800">Brouillon</span> : null}
                  </td>
                  <td className="px-6 py-4 text-sm text-gray-600">{action.priority}</td>
                  <td className="px-6 py-4 text-sm text-gray-600">{getStatusLabel(action.status)}</td>
                  <td className="px-6 py-4 text-sm text-gray-600">{getPiloteLabel(action.pilote)}</td>
                  <td className="px-6 py-4 text-sm text-gray-600">{action.budget_costs != null ? `${action.budget_costs.toLocaleString()} €` : "-"}</td>
                  <td className="px-6 py-4 text-sm text-gray-600">{action.is_subsidized_by_program ? "Oui" : "Non"}</td>
                  <td className="px-6 py-4 text-sm text-gray-600">{action.date_start ? new Date(action.date_start).toLocaleDateString() : "-"}</td>
                  <td className="px-6 py-4 text-sm text-gray-600">{action.date_end ? new Date(action.date_end).toLocaleDateString() : "-"}</td>
                </tr>
              ))
            ])}
          </tbody>
        </table>
      </div>
      <FinaliserModal item={finalizeItem} onClose={() => setFinalizeItem(null)} onCreated={onCreated} />
      <NewActionModal isOpen={isModalOpen} onClose={() => setIsModalOpen(false)} onCreated={onCreated} />
      {panelCode && <FichePanel key={panelCode} fiche={FICHE_BY_CODE[panelCode]} onClose={() => setPanelCode(null)} />}
    </ProtoContext.Provider>
  )
}
