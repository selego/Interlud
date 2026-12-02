// Champ d'une question du questionnaire, adapté à son type : boutons radio, cases à cocher toutes visibles,
// zone de texte, ou champ numérique court avec son unité. Libellé relié au champ, aide et erreur reliées par aria-describedby.

const INPUT_CLASS = "border rounded-lg bg-white px-3 py-2.5 text-base leading-snug focus:outline-none focus:border-[#1B7A47] focus:ring-2 focus:ring-[#2DAC6A]/30"

export default function QuestionField({ question, value, error, onChange }) {
  const id = `q-${question._id}`
  const describedBy =
    [question.description && `${id}-hint`, question.type === "number" && question.value_unit && `${id}-unit`, error && `${id}-err`].filter(Boolean).join(" ") || undefined

  const label = (
    <>
      {question.label}
      {question.required && (
        <>
          <span className="text-[#CE0500] font-bold ml-1" aria-hidden="true">
            *
          </span>
          <span className="sr-only"> (obligatoire)</span>
        </>
      )}
    </>
  )
  const hint = question.description && (
    <p id={`${id}-hint`} className="text-[15px] text-[#4F6059] mt-1 max-w-[62ch] whitespace-pre-line">
      {question.description}
    </p>
  )
  const errorText = error && (
    <p id={`${id}-err`} className="text-[15px] font-semibold text-[#CE0500] mt-1.5">
      <span className="sr-only">Erreur : </span>
      {error}
    </p>
  )

  if (question.type === "radio" || question.type === "checkbox") {
    const many = question.type === "checkbox"
    return (
      <fieldset aria-describedby={describedBy}>
        <legend className="text-lg font-bold leading-snug text-[#0A3641]">{label}</legend>
        {many && <p className="text-[15px] text-[#4F6059] mt-1">Plusieurs réponses possibles.</p>}
        {hint}
        {errorText}
        <div className={`grid gap-1.5 mt-2.5 ${(question.value_possibilities || []).length > 5 ? "sm:grid-cols-2 max-w-[640px]" : "max-w-[420px]"}`}>
          {(question.value_possibilities || []).map((option, index) => {
            const checked = many ? (value || []).includes(option) : value === option
            return (
              <label
                key={option}
                className={`flex items-start gap-3 px-3 py-2 rounded-lg border cursor-pointer bg-white focus-within:outline focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-[#0A3641] ${
                  checked ? "border-[#1B7A47] bg-[#F9FFFC] shadow-[inset_0_0_0_1px_#1B7A47]" : "border-[#E1E5E8]"
                }`}
              >
                <input
                  type={question.type}
                  id={index === 0 ? id : undefined}
                  name={id}
                  value={option}
                  checked={checked}
                  aria-invalid={error ? true : undefined}
                  onChange={(e) => onChange(many ? question.value_possibilities.filter((o) => (o === option ? e.target.checked : (value || []).includes(o))) : option)}
                  className="w-5 h-5 mt-0.5 shrink-0 accent-[#1B7A47]"
                />
                <span>{option}</span>
              </label>
            )
          })}
        </div>
      </fieldset>
    )
  }

  return (
    <div>
      <label htmlFor={id} className="block text-lg font-bold leading-snug text-[#0A3641]">
        {label}
      </label>
      {hint}
      {errorText}
      {question.type === "number" ? (
        <div className="flex items-center gap-2.5 mt-2.5">
          <input
            id={id}
            type="text"
            inputMode="decimal"
            autoComplete="off"
            value={value ?? ""}
            aria-describedby={describedBy}
            aria-invalid={error ? true : undefined}
            onChange={(e) => onChange(e.target.value)}
            className={`${INPUT_CLASS} w-32 text-right tabular-nums ${error ? "border-[#CE0500]" : "border-[#8A9A95]"}`}
          />
          {question.value_unit && (
            <span id={`${id}-unit`} className="text-[15px] text-[#4F6059]">
              {question.value_unit}
            </span>
          )}
        </div>
      ) : (
        <textarea
          id={id}
          rows={3}
          value={value ?? ""}
          aria-describedby={describedBy}
          aria-invalid={error ? true : undefined}
          onChange={(e) => onChange(e.target.value)}
          className={`${INPUT_CLASS} block w-full max-w-[62ch] min-h-[96px] resize-y mt-2.5 ${error ? "border-[#CE0500]" : "border-[#8A9A95]"}`}
        />
      )}
    </div>
  )
}
