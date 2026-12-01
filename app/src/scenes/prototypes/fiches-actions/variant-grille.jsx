// Variante 1 — Grille de cartes : les 10 types en cartes, la fiche détaillée à droite, puis les années.
import React, { useEffect, useState } from "react"
import { FICHES } from "./data"
import {
  CodeChip,
  CreatingView,
  ExistingFormFields,
  FicheDetails,
  FicheIcon,
  InfoButton,
  ModalFooter,
  ProtoModal,
  YearsFields,
  YearsWarning,
  emptyForm,
  useSimulatedCreate,
  validateForm
} from "./shared"

export default function NewActionGrille({ isOpen, onClose, onCreated }) {
  const [fiche, setFiche] = useState(null)
  const [form, setForm] = useState(emptyForm())
  const [errors, setErrors] = useState({})
  const [creating, create] = useSimulatedCreate(onCreated)

  useEffect(() => {
    if (!isOpen) return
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

  return (
    <ProtoModal isOpen={isOpen} onClose={() => !creating && onClose()} className="max-w-6xl">
      <div className="p-8">
        <h2 className="text-2xl font-bold text-gray-800 mb-2">Ajouter une action</h2>
        <p className="text-sm text-gray-500 mb-6 leading-snug">
          Quel type d’action menez-vous ? Chaque type d’action correspond à une méthode de calcul : choisissez celui qui décrit le mieux votre projet.
        </p>
        {creating ? (
          <CreatingView />
        ) : (
          <div className="grid grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)] gap-6 h-[calc(100vh-13rem)] max-h-[760px]">
            <div className="overflow-y-auto pr-1 -mr-1" role="radiogroup" aria-label="Type d’action">
              <div className="grid grid-cols-2 gap-3 p-1">
                {FICHES.map((f) => (
                  <button
                    key={f.code}
                    type="button"
                    role="radio"
                    aria-checked={fiche?.code === f.code}
                    onClick={() => {
                      setFiche(f)
                      setErrors({})
                    }}
                    className={`flex flex-col justify-start text-left rounded-xl border p-4 transition-colors duration-150 ${
                      fiche?.code === f.code ? "border-primary-green bg-green-50 ring-1 ring-primary-green" : "border-gray-200 bg-white hover:border-primary-green/60 hover:bg-gray-50"
                    }`}
                  >
                    <div className="flex items-start gap-3">
                      <FicheIcon fiche={f} />
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-gray-800 leading-snug">
                          {f.title} <CodeChip fiche={f} />
                        </p>
                        <p className="text-[13px] text-gray-600 leading-snug mt-1.5 line-clamp-3">{f.concretement}</p>
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            </div>

            <div className="overflow-y-auto rounded-xl border border-gray-200 bg-white">
              {!fiche ? (
                <div className="h-full flex flex-col items-center justify-center text-center px-10 bg-gray-50/60">
                  <span className="fr-icon-cursor-line fr-icon--lg text-gray-300 mb-4" aria-hidden="true" />
                  <p className="text-sm font-semibold text-gray-700 mb-1">Choisissez un type d’action</p>
                  <p className="text-sm text-gray-500 leading-snug">Sa fiche s’affichera ici, avec les deux années à saisir.</p>
                </div>
              ) : (
                <div className="p-6">
                  <div className="flex items-start gap-4 mb-6">
                    <FicheIcon fiche={fiche} size="lg" />
                    <div className="flex-1 min-w-0">
                      <p className="text-lg font-bold text-gray-800 leading-tight mb-2">{fiche.title}</p>
                      <p className="text-xs text-gray-500 leading-snug">
                        <CodeChip fiche={fiche} /> <span className="ml-1">{fiche.official}</span>
                      </p>
                    </div>
                    <InfoButton fiche={fiche} />
                  </div>
                  <FicheDetails fiche={fiche} compact />
                  <hr className="my-6 border-gray-200" />
                  <div className="space-y-5">
                    <YearsFields form={form} setForm={setForm} errors={errors} />
                    <YearsWarning />
                    <ExistingFormFields form={form} setForm={setForm} errors={errors} />
                    <ModalFooter onCancel={onClose} onSubmit={submit} />
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </ProtoModal>
  )
}
