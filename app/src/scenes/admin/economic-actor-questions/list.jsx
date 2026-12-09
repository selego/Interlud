import React, { useState, useEffect } from "react"
import { useNavigate } from "react-router-dom"
import Modal from "@/components/modal"
import api from "@/services/api"
import toast from "react-hot-toast"
import Skeleton, { SkeletonRows } from "@/components/Skeleton"
import Pagination from "@/components/pagination"
import Checkbox from "@codegouvfr/react-dsfr/Checkbox"

const TYPE_LABELS = { number: "Nombre", text: "Texte libre", radio: "Choix unique", checkbox: "Choix multiples" }

export default function List() {
  const navigate = useNavigate()
  // null tant que la recherche n'a pas répondu : squelette de tableau plutôt qu'un tableau vide
  const [questions, setQuestions] = useState(null)
  const [isModalOpen, setIsModalOpen] = useState(false)
  const [filters, setFilters] = useState({ page: 0, limit: 20 })
  const [total, setTotal] = useState(0)

  const fetchQuestions = async () => {
    try {
      const { ok, data, code, total } = await api.post("/economic_actor_question/search", filters)
      if (!ok) return toast.error(code || "Une erreur est survenue")
      setQuestions(data)
      setTotal(total)
    } catch (error) {
      toast.error(error.code || "Une erreur est survenue")
    } finally {
      // Échec de la recherche : on sort du chargement (état vide après le toast d'erreur)
      setQuestions((current) => current ?? [])
    }
  }

  useEffect(() => {
    fetchQuestions()
  }, [filters])

  return (
    <div className="p-8">
      <div className="flex justify-between items-center mb-6">
        <h1 className="text-3xl font-bold">Questionnaire acteurs économiques</h1>
        <div className="flex gap-3">
          <button onClick={() => navigate("/admin/economic-actor-questions/answers")} className="px-4 py-2 rounded-lg border border-primary-green text-primary-green text-sm">
            Voir les réponses
          </button>
          <button onClick={() => setIsModalOpen(true)} className="button-primary">
            Ajouter une question
          </button>
        </div>
      </div>
      <p className="text-sm text-gray-600 mb-6 max-w-3xl">
        Les questions actives sont affichées aux acteurs économiques sur leur page « Questionnaire », dans l'ordre indiqué. Leurs réponses sont enregistrées sur la plateforme, sans lien avec
        les fichiers Excel.
      </p>

      <IntroText />

      {questions?.length === 0 ? (
        <div className="flex items-center justify-center py-12">
          <div className="text-center text-gray-600">
            <p className="text-lg">Aucune question pour le moment</p>
            <p className="text-sm mt-1">Cliquez sur « Ajouter une question » pour créer la première.</p>
          </div>
        </div>
      ) : (
        <table className="w-full overflow-hidden card-shadow">
          <thead className="bg-gray-100">
            <tr>
              <th className="px-6 py-3 text-left text-sm font-semibold text-gray-700">Ordre</th>
              <th className="px-6 py-3 text-left text-sm font-semibold text-gray-700">Question</th>
              <th className="px-6 py-3 text-left text-sm font-semibold text-gray-700">Type</th>
              <th className="px-6 py-3 text-left text-sm font-semibold text-gray-700">Fiches rattachées</th>
              <th className="px-6 py-3 text-left text-sm font-semibold text-gray-700">Statut</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-200">
            {!questions && <SkeletonRows cols={5} />}
            {questions?.map((question) => (
              <tr key={question._id} className="hover:bg-gray-50 cursor-pointer" onClick={() => navigate(`/admin/economic-actor-questions/${question._id}`)}>
                <td className="px-6 py-4 text-sm text-gray-600">{question.order}</td>
                <td className="px-6 py-4 text-sm font-medium text-gray-900">
                  {question.label}
                  {question.required && <span className="ml-2 inline-flex text-[11px] font-semibold px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 whitespace-nowrap">Obligatoire</span>}
                </td>
                <td className="px-6 py-4 text-sm text-gray-600">{TYPE_LABELS[question.type]}</td>
                <td className="px-6 py-4 text-sm text-gray-600">{question.actions?.length ? question.actions.map((action) => action.name).join(", ") : "-"}</td>
                <td className="px-6 py-4 text-sm text-gray-600">{question.active ? "Active" : "Désactivée"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <AddQuestionModal isOpen={isModalOpen} onClose={() => setIsModalOpen(false)} />
      {total > filters.limit && (
        <Pagination
          total={total}
          per_page={filters.limit}
          currentPage={filters.page + 1}
          onNext={() => setFilters({ ...filters, page: filters.page + 1 })}
          onPrevious={() => setFilters({ ...filters, page: filters.page - 1 })}
        />
      )}
    </div>
  )
}

function IntroText() {
  const [form, setForm] = useState(null)
  const [saving, setSaving] = useState(false)
  const [loadFailed, setLoadFailed] = useState(false)

  const fetchForm = async () => {
    try {
      const { ok, data, code } = await api.get("/economic_actor_form")
      if (!ok) {
        setLoadFailed(true)
        return toast.error(code || "Une erreur est survenue")
      }
      setForm(data)
    } catch (error) {
      setLoadFailed(true)
      toast.error(error.code || "Une erreur est survenue")
    }
  }

  const handleSave = async () => {
    try {
      setSaving(true)
      const { ok, data, code } = await api.put("/economic_actor_form", form)
      if (!ok) return toast.error(code || "Une erreur est survenue")
      setForm(data)
      toast.success("Texte explicatif sauvegardé !")
    } catch (error) {
      toast.error(error.code || "Une erreur est survenue")
    } finally {
      setSaving(false)
    }
  }

  useEffect(() => {
    fetchForm()
  }, [])

  // Échec du chargement : bloc masqué (le toast signale l'erreur)
  if (!form && loadFailed) return null
  // Squelette du bloc tant que le texte n'a pas répondu
  if (!form)
    return (
      <div className="space-y-4 card-shadow mb-6" role="status" aria-live="polite">
        <span className="sr-only">Chargement…</span>
        <Skeleton className="h-6 w-48" />
        <Skeleton className="h-4 w-3/4" />
        <Skeleton className="h-24 w-full" />
      </div>
    )

  return (
    <div className="space-y-4 card-shadow mb-6">
      <h2 className="text-lg font-semibold text-gray-900 pb-2 border-b">Texte explicatif</h2>
      <p className="text-sm text-gray-600">Affiché en haut de la page « Questionnaire » des acteurs économiques. Laissez vide pour ne rien afficher.</p>
      <textarea
        value={form.intro_text || ""}
        onChange={(e) => setForm({ ...form, intro_text: e.target.value })}
        rows="4"
        placeholder="Exemple : ces questions nous aident à mieux connaître votre activité. Vos réponses sont enregistrées au fur et à mesure."
        className="w-full input-primary rounded-lg"
      />
      <div className="flex justify-end">
        <button onClick={handleSave} disabled={saving} className="button-primary disabled:opacity-60">
          {saving ? "Enregistrement..." : "Enregistrer"}
        </button>
      </div>
    </div>
  )
}

const AddQuestionModal = ({ isOpen, onClose }) => {
  const navigate = useNavigate()
  const [label, setLabel] = useState("")
  const [required, setRequired] = useState(false)

  // Pas de double création sur un double-clic : bouton désactivé pendant l'envoi
  const [isCreating, setIsCreating] = useState(false)
  const createQuestion = async () => {
    try {
      if (!label.trim()) return toast.error("Veuillez entrer l'intitulé de la question")
      setIsCreating(true)
      const { ok, data, code } = await api.post("/economic_actor_question", { label, required })
      if (!ok) return toast.error(code || "Une erreur est survenue")
      navigate(`/admin/economic-actor-questions/${data._id}`)
    } catch (error) {
      toast.error(error.code || "Une erreur est survenue")
    } finally {
      setIsCreating(false)
    }
  }

  // Formulaire vidé à la fermeture : une nouvelle ouverture ne reprend pas la saisie précédente
  const handleClose = () => {
    setLabel("")
    setRequired(false)
    onClose()
  }

  return (
    <Modal isOpen={isOpen} onClose={handleClose} className="max-w-md">
      <div className="p-8">
        <div className="flex justify-between items-center mb-6">
          <h2 className="text-2xl font-bold text-gray-800">Ajouter une question</h2>
        </div>

        <div className="mb-2">
          <label className="block text-sm font-semibold text-gray-700 mb-2">Intitulé de la question</label>
          <input
            type="text"
            placeholder="Entrez l'intitulé"
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault()
                if (!isCreating) createQuestion()
              }
            }}
            className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-green focus:border-transparent transition-all"
          />
        </div>

        <Checkbox
          small
          options={[{ label: "Question obligatoire", nativeInputProps: { checked: required, onChange: (e) => setRequired(e.target.checked) } }]}
        />

        <p className="text-xs text-gray-600 mb-6">Vous choisirez ensuite le type de réponse et les options.</p>

        <div className="flex justify-end gap-3">
          <button onClick={createQuestion} disabled={isCreating} className="button-primary disabled:opacity-50">
            {isCreating ? "Création..." : "Créer"}
          </button>
        </div>
      </div>
    </Modal>
  )
}
