import React, { useState, useEffect, useRef } from "react"
import api from "@/services/api"
import toast from "react-hot-toast"
import useStore from "@/services/store"
import Loader from "@/components/loader"
import QuestionField from "./QuestionField"

// Questionnaire « pas à pas » : une étape par section, enregistrement à chaque changement d'étape, puis un récapitulatif.

const DEFAULT_SECTION = "Questions générales"
const BUTTON_CLASS =
  "inline-flex items-center rounded-xl bg-[#1B7A47] hover:bg-[#166339] text-white font-semibold px-5 py-3 transition-colors disabled:opacity-60 disabled:cursor-default"
const LINK_CLASS = "text-[#1B7A47] underline underline-offset-[3px] hover:no-underline"
const REQUIRED_MESSAGES = {
  number: "Saisissez un nombre",
  text: "Saisissez une réponse",
  radio: "Sélectionnez une réponse",
  checkbox: "Sélectionnez au moins une réponse"
}

// Étapes dans l'ordre des questions : une par section, les questions sans section vont dans « Questions générales »
const groupBySection = (questions) => {
  const steps = []
  for (const question of questions) {
    const title = question.section?.trim() || DEFAULT_SECTION
    const step = steps.find((s) => s.title === title)
    if (step) step.questions.push(question)
    else steps.push({ title, questions: [question] })
  }
  return steps
}

// Valeur affichée dans le champ, à partir de la réponse enregistrée
const toDraft = (question, answer) => {
  const value = answer?.value?.[question.type]
  // Une option retirée par l'admin n'est plus une réponse
  if (question.type === "checkbox") return (question.value_possibilities || []).filter((option) => (value || []).includes(option))
  // L'API enregistre la réponse sans les espaces autour : on retrouve l'option telle que l'admin l'a saisie
  if (question.type === "radio") return (question.value_possibilities || []).find((option) => option.trim() === String(value ?? "").trim()) ?? ""
  // Écriture décimale, jamais exponentielle (1e-7), pour rester acceptée par la validation
  if (question.type === "number")
    return value === null || value === undefined ? "" : value.toLocaleString("en-US", { useGrouping: false, maximumFractionDigits: 20 }).replace(".", ",")
  return value ?? ""
}

// Valeur envoyée à l'API, à partir de la saisie. Nombre : chiffres avec virgule ou point décimal, sinon NaN (refusé à la validation)
const toApiValue = (question, draft) => {
  if (question.type === "checkbox") return draft || []
  // Option envoyée telle que l'admin l'a saisie : l'API vérifie l'égalité exacte
  if (question.type === "radio") return draft ?? ""
  const text = String(draft ?? "").trim()
  if (question.type === "number") return text === "" ? null : /^-?\d+([.,]\d+)?$/.test(text) ? Number(text.replace(",", ".")) : NaN
  return text
}

// Partie de la réponse enregistrée qui n'est plus proposée (option retirée par l'admin) : liste vide sinon
const staleValues = (question, answer) => {
  const value = answer?.value?.[question.type]
  const options = question.value_possibilities || []
  if (question.type === "checkbox") return (value || []).filter((v) => !options.includes(v))
  if (question.type === "radio") {
    const text = String(value ?? "").trim()
    return text && !options.some((option) => option.trim() === text) ? [text] : []
  }
  return []
}

const isFilled = (question, draft) => (question.type === "checkbox" ? (draft || []).length > 0 : String(draft ?? "").trim() !== "")

const errorFor = (question, draft, checkRequired) => {
  if (question.type === "number" && isFilled(question, draft) && !Number.isFinite(toApiValue(question, draft))) return "Saisissez un nombre, par exemple 12 ou 4,5"
  if (checkRequired && question.required && !isFilled(question, draft)) return REQUIRED_MESSAGES[question.type]
  return null
}

const displayValue = (question, draft) => {
  if (!isFilled(question, draft)) return null
  if (question.type === "checkbox") return draft.join(", ")
  if (question.type === "number" && question.value_unit) return `${draft} ${question.value_unit}`
  return draft
}

const formatTime = (date) => `${String(date.getHours()).padStart(2, "0")}h${String(date.getMinutes()).padStart(2, "0")}`

// Place le focus après le rendu (changement d'étape, résumé d'erreurs)
const focusLater = (getElement) => setTimeout(() => getElement()?.focus())

export default function Questionnaire() {
  const { user } = useStore()

  if (user.role !== "economic_actor") {
    return (
      <div className="p-8">
        <h1 className="text-3xl font-bold mb-4">Questionnaire</h1>
        <p className="text-gray-600">Ce questionnaire est réservé aux acteurs économiques.</p>
      </div>
    )
  }

  return (
    <div className="w-full max-w-[760px] mx-auto px-4 py-8">
      <Questions />
    </div>
  )
}

function IntroText() {
  const [form, setForm] = useState(null)

  const fetchForm = async () => {
    try {
      const { ok, data, code } = await api.get("/economic_actor_form")
      if (!ok) return toast.error(code || "Une erreur est survenue")
      setForm(data)
    } catch (error) {
      toast.error(error.code || "Une erreur est survenue")
    }
  }

  useEffect(() => {
    fetchForm()
  }, [])

  if (!form?.intro_text) return null

  return <p className="mt-6 bg-[#F3F7F6] border-l-4 border-[#56BDB8] rounded-r-lg px-4 py-3 text-[15px] text-[#33443E] whitespace-pre-line">{form.intro_text}</p>
}

function Questions() {
  const [questions, setQuestions] = useState(null)
  const [failed, setFailed] = useState(false)

  const fetchQuestions = async () => {
    try {
      setFailed(false)
      // La recherche renvoie 100 questions au plus par page : on charge toutes les pages
      const all = []
      for (let page = 0; ; page++) {
        const { ok, data, total, code } = await api.post("/economic_actor_question/search", { page, limit: 100 })
        if (!ok) {
          setFailed(true)
          return toast.error(code || "Une erreur est survenue")
        }
        all.push(...data)
        if (!data.length || all.length >= total) break
      }
      setQuestions(all)
    } catch (error) {
      setFailed(true)
      toast.error(error.code || "Une erreur est survenue")
    }
  }

  useEffect(() => {
    fetchQuestions()
  }, [])

  if (failed) return <LoadError onRetry={fetchQuestions} />
  if (!questions) return <Loader />

  if (questions.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-12 text-gray-400">
        <h1 className="text-3xl font-bold mb-4 text-gray-900">Questionnaire</h1>
        <p className="text-sm font-medium">Aucune question n'est disponible pour le moment.</p>
      </div>
    )
  }

  return <Answers questions={questions} />
}

function Answers({ questions }) {
  const [answers, setAnswers] = useState(null)
  const [failed, setFailed] = useState(false)

  const fetchAnswers = async () => {
    try {
      setFailed(false)
      const { ok, data, code } = await api.get("/economic_actor_answer/mine")
      if (!ok) {
        setFailed(true)
        return toast.error(code || "Une erreur est survenue")
      }
      setAnswers(data)
    } catch (error) {
      setFailed(true)
      toast.error(error.code || "Une erreur est survenue")
    }
  }

  useEffect(() => {
    fetchAnswers()
  }, [])

  if (failed) return <LoadError onRetry={fetchAnswers} />
  if (!answers) return <Loader />

  return <Steps questions={questions} answers={answers} setAnswers={setAnswers} />
}

function Steps({ questions, answers, setAnswers }) {
  const steps = groupBySection(questions)
  const [draft, setDraft] = useState(() =>
    Object.fromEntries(
      questions.map((q) => [
        q._id,
        toDraft(
          q,
          answers.find((a) => a.question_id === q._id)
        )
      ])
    )
  )
  // Reprise : première étape incomplète, ou le récapitulatif si tout est rempli
  const [step, setStep] = useState(() => {
    const index = steps.findIndex((s) => s.questions.some((q) => !isFilled(q, draft[q._id])))
    return index === -1 ? steps.length : index
  })
  const [view, setView] = useState("form") // form | later | done
  const [fromRecap, setFromRecap] = useState(false)
  const [attempted, setAttempted] = useState(null) // null | "format" | "all"
  const [saveFailed, setSaveFailed] = useState(false)
  const [saving, setSaving] = useState(false)
  const [lastSaved, setLastSaved] = useState(null)
  // Questions à envoyer même si la saisie égale la réponse connue : enregistrement à l'issue incertaine, ou réponse retirée à effacer
  const [toResend, setToResend] = useState({})
  const headingRef = useRef(null)
  const summaryRef = useRef(null)

  const goTo = (index, focusId) => {
    setStep(index)
    setView("form")
    setAttempted(focusId ? "all" : null)
    setSaveFailed(false)
    window.scrollTo(0, 0)
    focusLater(() => (focusId ? document.getElementById(focusId) : headingRef.current))
  }

  // Enregistre une à une les réponses modifiées de l'étape avec la route existante
  const saveStep = async () => {
    setSaving(true)
    try {
      let changed = false
      for (const question of steps[step].questions) {
        const saved = toApiValue(
          question,
          toDraft(
            question,
            answers.find((a) => a.question_id === question._id)
          )
        )
        if (!toResend[question._id] && JSON.stringify(toApiValue(question, draft[question._id])) === JSON.stringify(saved)) continue
        // Marquée avant l'envoi : si la réponse se perd, la base a peut-être reçu la valeur, on la réenverra quoi qu'il arrive
        setToResend((prev) => ({ ...prev, [question._id]: true }))
        const { ok, data } = await api.put(`/economic_actor_answer/mine/${question._id}`, { value: { [question.type]: toApiValue(question, draft[question._id]) } })
        if (!ok) return false
        // Réponse connue mise à jour seulement après un succès
        setAnswers((prev) => [...prev.filter((a) => a.question_id !== data.question_id), data])
        setToResend((prev) => {
          const next = { ...prev }
          delete next[question._id]
          return next
        })
        changed = true
      }
      if (changed) setLastSaved(new Date())
      return true
    } catch (error) {
      return false
    } finally {
      setSaving(false)
    }
  }

  // next : obligatoires vérifiés ; prev et later : seul le format est vérifié
  const submit = async (target) => {
    const mode = target === "next" ? "all" : "format"
    if (steps[step].questions.some((q) => errorFor(q, draft[q._id], mode === "all"))) {
      setAttempted(mode)
      setSaveFailed(false)
      return focusLater(() => summaryRef.current)
    }
    setAttempted(null)
    if (!(await saveStep())) {
      setSaveFailed(true)
      return focusLater(() => summaryRef.current)
    }
    setSaveFailed(false)
    if (target === "later") {
      window.scrollTo(0, 0)
      setView("later")
      return focusLater(() => headingRef.current)
    }
    if (target === "prev") return goTo(step - 1)
    setFromRecap(false)
    goTo(fromRecap ? steps.length : step + 1)
  }

  if (view === "later" || view === "done") {
    return (
      <div className="bg-white rounded-xl card-shadow !p-6 md:!px-11 md:!py-9">
        <h1 ref={headingRef} tabIndex={-1} className="text-3xl font-bold text-[#0A3641] leading-tight focus:outline-none">
          Vos réponses sont enregistrées
        </h1>
        <p className="mt-3">
          {view === "later"
            ? "Vous pourrez reprendre quand vous voulez depuis l'onglet « Questionnaire » : vous retrouverez vos réponses à la première étape incomplète."
            : "Toutes les questions obligatoires ont une réponse. Vous pouvez modifier vos réponses à tout moment."}
        </p>
        <div className="mt-8">
          <button type="button" className={BUTTON_CLASS} onClick={() => (view === "later" ? goTo(step) : goTo(steps.length))}>
            {view === "later" ? "Reprendre le questionnaire" : "Revoir mes réponses"}
          </button>
        </div>
      </div>
    )
  }

  if (step >= steps.length) {
    return (
      <Recap
        steps={steps}
        draft={draft}
        headingRef={headingRef}
        summaryRef={summaryRef}
        goTo={goTo}
        setFromRecap={setFromRecap}
        onFinish={() => {
          window.scrollTo(0, 0)
          setView("done")
          focusLater(() => headingRef.current)
        }}
      />
    )
  }

  const errors = attempted ? steps[step].questions.map((q) => ({ question: q, error: errorFor(q, draft[q._id], attempted === "all") })).filter((e) => e.error) : []

  return (
    <div>
      {step > 0 && (
        <button type="button" className={`${LINK_CLASS} mb-3.5 text-[15px]`} disabled={saving} onClick={() => submit("prev")}>
          ← Étape précédente
        </button>
      )}
      <div className="bg-white rounded-xl card-shadow !p-6 md:!px-11 md:!py-9">
        <p className="text-sm font-semibold text-[#4F6059]">
          Étape {step + 1} sur {steps.length}
        </p>
        <h1 ref={headingRef} tabIndex={-1} className="text-3xl font-bold text-[#0A3641] leading-tight mt-0.5 mb-3.5 focus:outline-none">
          {steps[step].title}
        </h1>
        <div className="grid grid-flow-col auto-cols-fr gap-1.5" aria-hidden="true">
          {steps.map((s, index) => (
            <span key={s.title} className={`h-1.5 rounded-full ${index <= step ? "bg-[#2DAC6A]" : "bg-[#E3EAE7]"}`} />
          ))}
        </div>
        <p className="text-sm text-[#4F6059] mt-2.5">
          Étape suivante :{" "}
          <span className="font-semibold text-[#123314]">{fromRecap ? "Vérification de vos réponses" : steps[step + 1]?.title || "Vérification de vos réponses"}</span>
        </p>

        {step === 0 && <IntroText />}

        {(errors.length > 0 || saveFailed) && (
          <div
            ref={summaryRef}
            tabIndex={-1}
            role="alert"
            className="mt-6 border border-[#CE0500] border-l-[6px] rounded-lg bg-[#FDF1F1] px-[18px] py-3.5 focus:outline-none focus:ring-2 focus:ring-[#0A3641]"
          >
            {saveFailed ? (
              <>
                <h2 className="text-lg font-bold mb-1.5">Vos réponses n'ont pas pu être enregistrées</h2>
                <p>Elles sont conservées sur cette page. Vérifiez votre connexion internet, puis cliquez à nouveau sur le bouton.</p>
              </>
            ) : (
              <>
                <h2 className="text-lg font-bold mb-1.5">{errors.length > 1 ? "Des réponses sont à corriger" : "Une réponse est à corriger"}</h2>
                <ul className="list-disc pl-5">
                  {errors.map((e) => (
                    <li key={e.question._id}>
                      <a
                        href={`#q-${e.question._id}`}
                        className="text-[#CE0500] font-semibold underline"
                        onClick={(event) => {
                          event.preventDefault()
                          document.getElementById(`q-${e.question._id}`)?.focus()
                        }}
                      >
                        {e.question.label} : {e.error.charAt(0).toLowerCase() + e.error.slice(1)}
                      </a>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </div>
        )}

        <p className="text-[13px] text-[#4F6059] mt-[18px]">
          Les questions marquées d'un{" "}
          <span className="text-[#CE0500] font-bold" aria-hidden="true">
            *
          </span>
          <span className="sr-only">astérisque</span> sont obligatoires.
        </p>

        {/* Champs figés pendant l'enregistrement : une saisie en cours de requête ne serait pas envoyée */}
        <fieldset disabled={saving} className="mt-2">
          {steps[step].questions.map((question) => (
            <div key={question._id} className={`pt-8 ${errors.some((e) => e.question._id === question._id) ? "border-l-4 border-[#CE0500] pl-4 -ml-5" : ""}`}>
              <QuestionField
                question={question}
                value={draft[question._id]}
                error={errors.find((e) => e.question._id === question._id)?.error}
                onChange={(value) => setDraft((prev) => ({ ...prev, [question._id]: value }))}
              />
              <StaleNotice
                stale={staleValues(
                  question,
                  answers.find((a) => a.question_id === question._id)
                )}
                cleared={!!toResend[question._id]}
                onClear={() => setToResend((prev) => ({ ...prev, [question._id]: true }))}
              />
            </div>
          ))}
        </fieldset>

        <div className="flex flex-wrap items-center gap-x-6 gap-y-3 mt-10 pt-6 border-t border-[#EEF1F0]">
          <button type="button" className={BUTTON_CLASS} disabled={saving} onClick={() => submit("next")}>
            {saving ? "Enregistrement…" : "Enregistrer et continuer"}
          </button>
          <button type="button" className={LINK_CLASS} disabled={saving} onClick={() => submit("later")}>
            Enregistrer et terminer plus tard
          </button>
        </div>
        <p className="mt-3.5 text-sm text-[#4F6059]" aria-live="polite">
          {lastSaved ? `Dernier enregistrement à ${formatTime(lastSaved)}.` : "Vos réponses sont enregistrées à chaque étape."}
        </p>
      </div>
    </div>
  )
}

function Recap({ steps, draft, headingRef, summaryRef, goTo, setFromRecap, onFinish }) {
  const missing = steps.flatMap((s, index) => s.questions.filter((q) => errorFor(q, draft[q._id], true)).map((q) => ({ question: q, index })))

  return (
    <div>
      <button type="button" className={`${LINK_CLASS} mb-3.5 text-[15px]`} onClick={() => goTo(steps.length - 1)}>
        ← Étape précédente
      </button>
      <div className="bg-white rounded-xl card-shadow !p-6 md:!px-11 md:!py-9">
        <p className="text-sm font-semibold text-[#4F6059]">Dernière étape</p>
        <h1 ref={headingRef} tabIndex={-1} className="text-3xl font-bold text-[#0A3641] leading-tight mt-0.5 focus:outline-none">
          Vérifiez vos réponses
        </h1>

        {missing.length > 0 && (
          <div
            ref={summaryRef}
            tabIndex={-1}
            className="mt-6 border border-[#CE0500] border-l-[6px] rounded-lg bg-[#FDF1F1] px-[18px] py-3.5 focus:outline-none focus:ring-2 focus:ring-[#0A3641]"
          >
            <h2 className="text-lg font-bold mb-1.5">
              {missing.length > 1 ? `${missing.length} réponses obligatoires sont à compléter` : "Une réponse obligatoire est à compléter"}
            </h2>
            <ul className="list-disc pl-5">
              {missing.map((m) => (
                <li key={m.question._id}>
                  <a
                    href={`#q-${m.question._id}`}
                    className="text-[#CE0500] font-semibold underline"
                    onClick={(event) => {
                      event.preventDefault()
                      setFromRecap(true)
                      goTo(m.index, `q-${m.question._id}`)
                    }}
                  >
                    {m.question.label}
                  </a>
                </li>
              ))}
            </ul>
          </div>
        )}

        {steps.map((s, index) => (
          <section key={s.title}>
            <h2 className="flex items-baseline gap-4 text-xl font-bold text-[#0A3641] mt-8 mb-1">
              {s.title}
              <button
                type="button"
                className={`${LINK_CLASS} ml-auto text-[15px] font-normal`}
                onClick={() => {
                  setFromRecap(true)
                  goTo(index)
                }}
              >
                Modifier<span className="sr-only"> {s.title}</span>
              </button>
            </h2>
            <dl className="!m-0 !p-0">
              {s.questions.map((q) => (
                <div key={q._id} className="grid sm:grid-cols-2 gap-x-6 gap-y-1 py-3 border-b border-[#EEF1F0] text-[15px]">
                  <dt className="text-[#4F6059]">{q.label}</dt>
                  <dd
                    className={`whitespace-pre-line ${displayValue(q, draft[q._id]) ? "font-semibold text-[#123314]" : errorFor(q, draft[q._id], true) ? "font-semibold text-[#CE0500]" : "italic text-[#4F6059]"}`}
                  >
                    {displayValue(q, draft[q._id]) || (errorFor(q, draft[q._id], true) ? "Réponse obligatoire manquante" : "Non renseigné")}
                  </dd>
                </div>
              ))}
            </dl>
          </section>
        ))}

        <div className="flex flex-wrap items-center gap-x-6 gap-y-3 mt-10 pt-6 border-t border-[#EEF1F0]">
          <button type="button" className={BUTTON_CLASS} onClick={() => (missing.length ? focusLater(() => summaryRef.current) : onFinish())}>
            Terminer
          </button>
        </div>
        <p className="mt-3.5 text-sm text-[#4F6059]">Vos réponses sont déjà enregistrées. Vous pourrez les modifier à tout moment.</p>
      </div>
    </div>
  )
}

// Réponse enregistrée dont l'option a été retirée par l'admin : on la signale, et on permet de l'effacer explicitement
function StaleNotice({ stale, cleared, onClear }) {
  if (!stale.length) return null
  const text = stale.join(", ")
  return (
    <div className="mt-3 max-w-[62ch] rounded-lg border border-[#B34000] bg-[#FFF4EC] px-3.5 py-2.5 text-[15px]">
      {cleared ? (
        <p>Votre réponse précédente ({text}) sera effacée à l'enregistrement de cette étape.</p>
      ) : (
        <>
          <p>
            Votre réponse précédente ({text}) n'est plus proposée. Choisissez une autre réponse ou effacez-la.
          </p>
          <button type="button" className={`${LINK_CLASS} mt-1`} onClick={onClear}>
            Effacer ma réponse précédente
          </button>
        </>
      )}
    </div>
  )
}

function LoadError({ onRetry }) {
  return (
    <div className="flex flex-col items-center justify-center py-12 gap-3">
      <p className="text-sm text-gray-600">Impossible de charger le questionnaire.</p>
      <button onClick={onRetry} className="button-primary">
        Réessayer
      </button>
    </div>
  )
}
