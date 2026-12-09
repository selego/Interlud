import { useParams, useNavigate } from "react-router-dom"
import { useState, useEffect } from "react"
import { FiArrowLeft } from "react-icons/fi"
import api from "@/services/api"
import toast from "react-hot-toast"
import Select from "@/components/Select"
import Loader from "@/components/loader"
import LoadError from "@/components/LoadError"
import { FAQ_CATEGORIES } from "@/scenes/faq/data"

export default function View() {
  const { id } = useParams()
  const navigate = useNavigate()
  const [question, setQuestion] = useState(null)
  const [saving, setSaving] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [loadFailed, setLoadFailed] = useState(false)

  const getQuestion = async () => {
    setLoadFailed(false)
    try {
      const { ok, data, code } = await api.get(`/faq_question/${id}`)
      if (!ok) {
        setLoadFailed(true)
        return toast.error(code || "Une erreur est survenue")
      }
      setQuestion(data)
    } catch (error) {
      setLoadFailed(true)
      toast.error(error.code || "Une erreur est survenue")
    }
  }

  const handleSave = async () => {
    try {
      if (!question.question?.trim() || !question.answer?.trim()) return toast.error("Veuillez renseigner la question et la réponse")
      setSaving(true)
      const { ok, data, code } = await api.put(`/faq_question/${id}`, question)
      if (!ok) return toast.error(code || "Une erreur est survenue")
      setQuestion(data)
      toast.success("Question sauvegardée !")
    } catch (error) {
      toast.error(error.code || "Une erreur est survenue")
    } finally {
      setSaving(false)
    }
  }

  const handleDelete = async () => {
    try {
      if (!confirm("Supprimer cette question de la FAQ ? Cette action est définitive.")) return
      setDeleting(true)
      const { ok, code } = await api.delete(`/faq_question/${id}`)
      if (!ok) return toast.error(code || "Une erreur est survenue")
      toast.success("Question supprimée")
      navigate("/admin/faq")
    } catch (error) {
      toast.error(error.code || "Une erreur est survenue")
    } finally {
      setDeleting(false)
    }
  }

  useEffect(() => {
    getQuestion()
  }, [id])

  if (!question) return loadFailed ? <LoadError onRetry={getQuestion} backTo="/admin/faq" /> : <Loader />

  return (
    <div className="w-full max-w-7xl mx-auto px-4 py-8">
      <div className="mb-6">
        <div className="flex items-center gap-2 text-sm text-gray-600 mb-2">
          <button onClick={() => navigate("/admin/faq")} className="hover:text-primary-green transition-colors">
            FAQ
          </button>
          <span>/</span>
          <span className="text-gray-900 font-medium truncate max-w-[150px]">{question.question}</span>
        </div>
        <div className="flex items-center gap-3">
          <button
            onClick={() => navigate("/admin/faq")}
            className="p-2 rounded-full hover:bg-gray-100 text-gray-600 hover:text-primary-green transition-colors"
            aria-label="Revenir à la liste des questions"
          >
            <FiArrowLeft size={18} />
          </button>
          <h1 className="text-2xl md:text-3xl font-bold tracking-tight">{question.question || "Détails de la question"}</h1>
        </div>
      </div>

      <div className="space-y-4 card-shadow">
        <div>
          <label className="block text-sm font-medium mb-2">Question</label>
          <input type="text" value={question.question || ""} onChange={(e) => setQuestion({ ...question, question: e.target.value })} className="w-full input-primary" />
        </div>

        <div>
          <label className="block text-sm font-medium mb-2">Réponse (texte simple, les retours à la ligne sont conservés)</label>
          <textarea value={question.answer || ""} onChange={(e) => setQuestion({ ...question, answer: e.target.value })} rows="8" className="w-full input-primary rounded-lg" />
        </div>

        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className="block text-sm font-medium mb-2">Catégorie</label>
            <Select value={question.category || ""} onChange={(value) => setQuestion({ ...question, category: value })} options={FAQ_CATEGORIES.map((cat) => ({ value: cat.id, label: cat.label }))} />
          </div>

          <div>
            <label className="block text-sm font-medium mb-2">Ordre d'affichage (du plus petit au plus grand)</label>
            <input type="number" value={question.order ?? 0} onChange={(e) => setQuestion({ ...question, order: Number(e.target.value) })} className="w-full input-primary" />
          </div>
        </div>

        <label className="flex items-center gap-2 cursor-pointer">
          <input
            type="checkbox"
            checked={!!question.featured}
            onChange={(e) => setQuestion({ ...question, featured: e.target.checked })}
            className="w-4 h-4"
            style={{ accentColor: "#2DAC6A" }}
          />
          <span className="text-sm text-gray-700">Afficher aussi dans le widget d'aide (bouton en bas de chaque page)</span>
        </label>

        <div className="pt-4 mt-4 border-t border-light-border flex items-center justify-end gap-3">
          <button onClick={handleDelete} disabled={deleting} className="button-primary bg-red-600 inline-flex items-center gap-2 disabled:opacity-60">
            {deleting ? "Suppression..." : "Supprimer"}
          </button>
          <button onClick={handleSave} disabled={saving} className="button-primary inline-flex items-center gap-2 disabled:opacity-60">
            {saving ? "Enregistrement..." : "Enregistrer"}
          </button>
        </div>
      </div>
    </div>
  )
}
