// Variante 3 — Par objectif : 1. que voulez-vous améliorer ? 2. le type d'action (accordéon) 3. les années.
import React, { useEffect, useState } from "react"
import { FICHES, FICHE_BY_CODE, OBJECTIFS } from "./data"
import {
  ChosenTypeBox,
  CodeChip,
  CreatingView,
  ExistingFormFields,
  FicheIcon,
  ModalFooter,
  ProtoModal,
  TerrainChips,
  YearsFields,
  YearsWarning,
  emptyForm,
  useProto,
  useSimulatedCreate,
  validateForm
} from "./shared"

const STEPS = ["Votre objectif", "Le type d’action", "Les années"]

function Steps({ step }) {
  return (
    <ol className="flex items-center gap-3 mb-6">
      {STEPS.map((label, i) => (
        <li key={label} className="flex items-center gap-3">
          <span className="flex items-center gap-2">
            <span
              className={`w-6 h-6 rounded-full flex items-center justify-center text-xs font-semibold ${
                i < step ? "bg-secondary-green text-primary-green" : i === step ? "bg-primary-green text-white" : "bg-gray-100 text-gray-500"
              }`}
            >
              {i < step ? <span className="fr-icon-check-line fr-icon--xs" aria-hidden="true" /> : i + 1}
            </span>
            <span className={`text-sm ${i === step ? "font-semibold text-gray-800" : "text-gray-500"}`} aria-current={i === step ? "step" : undefined}>
              {label}
            </span>
          </span>
          {i < STEPS.length - 1 && <span className="w-8 h-px bg-gray-300" aria-hidden="true" />}
        </li>
      ))}
    </ol>
  )
}

function TypeAccordion({ codes, open, setOpen, onChoose }) {
  const proto = useProto()
  return (
    <ul className="space-y-3">
      {codes.map((code) => (
        <li key={code} className={`rounded-xl border overflow-hidden ${open === code ? "border-primary-green" : "border-gray-200"}`}>
          <button
            type="button"
            aria-expanded={open === code}
            onClick={() => setOpen(open === code ? null : code)}
            className={`w-full flex items-start gap-3 p-4 text-left transition-colors ${open === code ? "bg-green-50" : "hover:bg-gray-50"}`}
          >
            <FicheIcon fiche={FICHE_BY_CODE[code]} />
            <span className="flex-1 min-w-0">
              <span className="block text-sm font-bold text-gray-800 leading-snug">
                {FICHE_BY_CODE[code].title} <CodeChip fiche={FICHE_BY_CODE[code]} />
              </span>
              <span className="block text-[13px] text-gray-600 leading-snug mt-1">{FICHE_BY_CODE[code].concretement}</span>
            </span>
            <span className={`fr-icon-arrow-down-s-line fr-icon--sm text-gray-400 mt-1 transition-transform duration-200 ${open === code ? "rotate-180" : ""}`} aria-hidden="true" />
          </button>
          {open === code && (
            <div className="px-4 pb-4 pl-16 space-y-4">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-gray-500 mb-1.5">Exemples</p>
                <p className="text-[13px] text-gray-700 leading-relaxed">{FICHE_BY_CODE[code].exemples.join(" · ")}</p>
              </div>
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-gray-500 mb-2">Effets possibles sur le terrain</p>
                <TerrainChips fiche={FICHE_BY_CODE[code]} />
              </div>
              <div className="flex items-center justify-between gap-4 pt-1">
                <button type="button" onClick={() => proto.openFiche(code)} className="text-sm font-semibold text-primary-green hover:underline underline-offset-4">
                  Tout savoir sur ce type d’action
                </button>
                <button type="button" onClick={() => onChoose(FICHE_BY_CODE[code])} className="button-primary">
                  Choisir ce type d’action
                </button>
              </div>
            </div>
          )}
        </li>
      ))}
    </ul>
  )
}

export default function NewActionObjectif({ isOpen, onClose, onCreated }) {
  const [step, setStep] = useState(0)
  const [objectif, setObjectif] = useState(null)
  const [open, setOpen] = useState(null)
  const [fiche, setFiche] = useState(null)
  const [form, setForm] = useState(emptyForm())
  const [errors, setErrors] = useState({})
  const [creating, create] = useSimulatedCreate(onCreated)

  useEffect(() => {
    if (!isOpen) return
    setStep(0)
    setObjectif(null)
    setOpen(null)
    setFiche(null)
    setForm(emptyForm())
    setErrors({})
  }, [isOpen])

  const submit = () => {
    const errs = validateForm(form, { needInterlud: true })
    setErrors(errs)
    if (Object.keys(errs).length) return
    create({ name: form.name.trim() || fiche.official, fiche, draft: form.draft })
  }

  const chooseObjectif = (o) => {
    setObjectif(o)
    setOpen(o.codes[0])
    setStep(1)
  }

  return (
    <ProtoModal isOpen={isOpen} onClose={() => !creating && onClose()} className="max-w-2xl">
      <div className="p-8">
        <h2 className="text-2xl font-bold text-gray-800 mb-4">Ajouter une action</h2>
        {creating ? (
          <CreatingView />
        ) : (
          <>
            <Steps step={step} />
            {step === 0 && (
              <>
                <p className="text-base font-semibold text-gray-800 mb-4">Que voulez-vous améliorer ?</p>
                <div className="grid grid-cols-2 gap-3">
                  {OBJECTIFS.map((o) => (
                    <button
                      key={o.id}
                      type="button"
                      onClick={() => chooseObjectif(o)}
                      className="flex flex-col items-start justify-start text-left rounded-xl border border-gray-200 p-4 hover:border-primary-green hover:bg-green-50/60 transition-colors"
                    >
                      <FicheIcon fiche={o} />
                      <p className="text-sm font-bold text-gray-800 leading-snug mt-3 mb-2">{o.title}</p>
                      <ul className="space-y-1">
                        {o.codes.map((c) => (
                          <li key={c} className="text-xs text-gray-500 leading-snug">
                            {FICHE_BY_CODE[c].title}
                          </li>
                        ))}
                      </ul>
                    </button>
                  ))}
                </div>
                <div className="flex items-center justify-between pt-5">
                  <button type="button" onClick={onClose} className="px-2 py-2 text-sm text-gray-600 hover:text-gray-900">
                    Annuler
                  </button>
                  <button
                    type="button"
                    onClick={() => chooseObjectif({ id: "tous", title: "Les 10 types d’action", codes: FICHES.map((f) => f.code) })}
                    className="text-sm font-semibold text-primary-green hover:underline underline-offset-4"
                  >
                    Voir les 10 types d’action
                  </button>
                </div>
              </>
            )}
            {step === 1 && objectif && (
              <>
                <p className="text-base font-semibold text-gray-800 mb-4">{objectif.title}</p>
                <TypeAccordion
                  codes={objectif.codes}
                  open={open}
                  setOpen={setOpen}
                  onChoose={(f) => {
                    setFiche(f)
                    setStep(2)
                  }}
                />
                <button type="button" onClick={() => setStep(0)} className="inline-flex items-center gap-1 mt-5 px-1 py-1 text-sm text-gray-600 hover:text-gray-900">
                  <span className="fr-icon-arrow-left-line fr-icon--sm" aria-hidden="true" /> Changer d’objectif
                </button>
              </>
            )}
            {step === 2 && fiche && (
              <div className="space-y-5">
                <ChosenTypeBox fiche={fiche} caption={fiche.official} onChange={() => setStep(1)} />
                <YearsFields form={form} setForm={setForm} errors={errors} />
                <YearsWarning />
                <ExistingFormFields form={form} setForm={setForm} errors={errors} compact />
                <ModalFooter onCancel={onClose} onSubmit={submit} />
              </div>
            )}
          </>
        )}
      </div>
    </ProtoModal>
  )
}
