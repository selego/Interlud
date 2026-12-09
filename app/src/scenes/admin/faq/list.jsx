import React, { useState, useEffect } from "react"
import { Link, useNavigate } from "react-router-dom"
import Modal from "@/components/modal"
import Select from "@/components/Select"
import api from "@/services/api"
import toast from "react-hot-toast"
import Loader from "@/components/loader"
import LoadError from "@/components/LoadError"
import { FAQ_CATEGORIES } from "@/scenes/faq/data"

export default function List() {
  const navigate = useNavigate()
  const [faq, setFaq] = useState(null)
  const [isModalOpen, setIsModalOpen] = useState(false)
  const [importing, setImporting] = useState(false)
  const [loadFailed, setLoadFailed] = useState(false)

  const fetchFaq = async () => {
    setLoadFailed(false)
    try {
      const { ok, data, code, isDefault } = await api.post("/faq_question/search", {})
      if (!ok) {
        setLoadFailed(true)
        return toast.error(code || "Une erreur est survenue")
      }
      setFaq({ questions: data, isDefault })
    } catch (error) {
      setLoadFailed(true)
      toast.error(error.code || "Une erreur est survenue")
    }
  }

  const handleImport = async () => {
    try {
      setImporting(true)
      const { ok, code } = await api.post("/faq_question/import")
      if (!ok) return toast.error(code || "Une erreur est survenue")
      toast.success("FAQ importée : vous pouvez maintenant la modifier")
      fetchFaq()
    } catch (error) {
      toast.error(error.code || "Une erreur est survenue")
    } finally {
      setImporting(false)
    }
  }

  useEffect(() => {
    fetchFaq()
  }, [])

  if (!faq) return loadFailed ? <LoadError onRetry={fetchFaq} /> : <Loader />

  return (
    <div className="p-8">
      <div className="flex justify-between items-center mb-6">
        <h1 className="text-3xl font-bold">FAQ</h1>
        {!faq.isDefault && (
          <button onClick={() => setIsModalOpen(true)} className="button-primary">
            Ajouter une question
          </button>
        )}
      </div>
      <p className="text-sm text-gray-600 mb-6 max-w-3xl">
        Les questions sont affichées sur la page « Foire aux questions », par catégorie et dans l'ordre indiqué. Celles marquées « Widget » apparaissent aussi dans le bouton d'aide en bas de
        chaque page.
      </p>

      {faq.isDefault && (
        <div className="card-shadow mb-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <p className="text-sm text-gray-700 max-w-3xl">
            La FAQ affichée aux utilisateurs est encore le contenu d'origine de la plateforme. Importez-la pour pouvoir modifier, ajouter, supprimer ou réordonner les questions.
          </p>
          <button onClick={handleImport} disabled={importing} className="button-primary shrink-0 disabled:opacity-60">
            {importing ? "Import..." : "Importer la FAQ actuelle"}
          </button>
        </div>
      )}

      <table className="w-full overflow-hidden card-shadow">
        <thead className="bg-gray-100">
          <tr>
            <th className="px-6 py-3 text-left text-sm font-semibold text-gray-700">Ordre</th>
            <th className="px-6 py-3 text-left text-sm font-semibold text-gray-700">Question</th>
            <th className="px-6 py-3 text-left text-sm font-semibold text-gray-700">Catégorie</th>
            <th className="px-6 py-3 text-left text-sm font-semibold text-gray-700">Widget</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-gray-200">
          {faq.questions.map((item) => (
            <tr
              key={item._id}
              className={faq.isDefault ? "" : "hover:bg-gray-50 cursor-pointer"}
              onClick={() => !faq.isDefault && navigate(`/admin/faq/${item._id}`)}
            >
              <td className="px-6 py-4 text-sm text-gray-600">{item.order}</td>
              <td className="px-6 py-4 text-sm font-medium text-gray-900">
                {faq.isDefault ? (
                  item.question
                ) : (
                  // Lien atteignable au clavier ; le clic sur la ligne reste possible
                  <Link to={`/admin/faq/${item._id}`} onClick={(e) => e.stopPropagation()} className="hover:underline">
                    {item.question}
                  </Link>
                )}
              </td>
              <td className="px-6 py-4 text-sm text-gray-600">{FAQ_CATEGORIES.find((cat) => cat.id === item.category)?.label || item.category}</td>
              <td className="px-6 py-4 text-sm text-gray-600">{item.featured ? "Oui" : "-"}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {!faq.isDefault && faq.questions.length === 0 && <p className="text-center text-gray-600 py-12">Aucune question pour le moment</p>}
      <AddQuestionModal isOpen={isModalOpen} onClose={() => setIsModalOpen(false)} />
    </div>
  )
}

const AddQuestionModal = ({ isOpen, onClose }) => {
  const navigate = useNavigate()
  const [question, setQuestion] = useState({ question: "", answer: "", category: FAQ_CATEGORIES[0].id })

  const createQuestion = async () => {
    try {
      if (!question.question.trim() || !question.answer.trim()) return toast.error("Veuillez renseigner la question et la réponse")
      const { ok, data, code } = await api.post("/faq_question", question)
      if (!ok) return toast.error(code || "Une erreur est survenue")
      navigate(`/admin/faq/${data._id}`)
    } catch (error) {
      toast.error(error.code || "Une erreur est survenue")
    }
  }

  // Formulaire vidé à la fermeture : une nouvelle ouverture ne reprend pas la saisie précédente
  const handleClose = () => {
    setQuestion({ question: "", answer: "", category: FAQ_CATEGORIES[0].id })
    onClose()
  }

  return (
    <Modal isOpen={isOpen} onClose={handleClose} className="max-w-xl">
      <div className="p-8">
        <h2 className="text-2xl font-bold text-gray-800 mb-6">Ajouter une question</h2>

        <div className="space-y-4 mb-6">
          <div>
            <label className="block text-sm font-semibold text-gray-700 mb-2">Catégorie</label>
            <Select value={question.category} onChange={(value) => setQuestion({ ...question, category: value })} options={FAQ_CATEGORIES.map((cat) => ({ value: cat.id, label: cat.label }))} />
          </div>
          <div>
            <label className="block text-sm font-semibold text-gray-700 mb-2">Question</label>
            <input type="text" value={question.question} onChange={(e) => setQuestion({ ...question, question: e.target.value })} className="w-full input-primary" />
          </div>
          <div>
            <label className="block text-sm font-semibold text-gray-700 mb-2">Réponse</label>
            <textarea value={question.answer} onChange={(e) => setQuestion({ ...question, answer: e.target.value })} rows="5" className="w-full input-primary rounded-lg" />
          </div>
        </div>

        <div className="flex justify-end gap-3">
          <button onClick={createQuestion} className="button-primary">
            Créer
          </button>
        </div>
      </div>
    </Modal>
  )
}
