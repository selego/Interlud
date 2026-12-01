// Variante 2 — Info à la demande : une ligne par type (icône, titre clair, code, « i ») ;
// après le choix, la liste se replie en un encadré et le formulaire apparaît sans défilement.
import React, { useEffect, useState } from "react"
import { FICHES } from "./data"
import {
  ChosenTypeBox,
  CodeChip,
  CreatingView,
  ExistingFormFields,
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

export default function NewActionInfo({ isOpen, onClose, onCreated }) {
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
    <ProtoModal isOpen={isOpen} onClose={() => !creating && onClose()} className="max-w-2xl">
      <div className="p-8">
        <h2 className="text-2xl font-bold text-gray-800 mb-6">Ajouter une action</h2>
        {creating ? (
          <CreatingView />
        ) : !fiche ? (
          <>
            <p className="text-sm font-semibold text-gray-700 mb-1">
              Type d’action <span className="text-red-500">*</span>
            </p>
            <p className="text-xs text-gray-500 mb-3 leading-snug">Choisissez le type qui décrit le mieux votre projet. Le bouton « i » affiche sa fiche complète.</p>
            <ul className="rounded-xl border border-gray-200 divide-y divide-gray-200 overflow-hidden">
              {FICHES.map((f) => (
                <li key={f.code} className="flex items-center gap-2 pr-3 hover:bg-gray-50 transition-colors">
                  <button type="button" onClick={() => setFiche(f)} className="flex-1 flex items-center gap-3 pl-3 py-2.5 text-left min-w-0">
                    <FicheIcon fiche={f} size="sm" />
                    <span className="flex-1 text-sm text-gray-800 leading-snug">{f.title}</span>
                    <CodeChip fiche={f} />
                  </button>
                  <InfoButton fiche={f} />
                </li>
              ))}
            </ul>
            <div className="flex justify-start pt-5">
              <button type="button" onClick={onClose} className="px-2 py-2 text-sm text-gray-600 hover:text-gray-900">
                Annuler
              </button>
            </div>
          </>
        ) : (
          <div className="space-y-5">
            <ChosenTypeBox fiche={fiche} caption={fiche.official} onChange={() => setFiche(null)} />
            <YearsFields form={form} setForm={setForm} errors={errors} />
            <YearsWarning />
            <ExistingFormFields form={form} setForm={setForm} errors={errors} compact />
            <ModalFooter onCancel={onClose} onSubmit={submit} />
          </div>
        )}
      </div>
    </ProtoModal>
  )
}
