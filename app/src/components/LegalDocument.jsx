import React from "react"

// Affiche un texte juridique décrit par une liste de blocs :
// "## Titre {#ancre}" → titre de section, "### Titre" → sous-titre, "- texte" → élément de liste,
// { table: { head, rows } } → tableau, toute autre chaîne → paragraphe.
// Dans le texte, **gras** est mis en gras ; les adresses e-mail et les liens web sont cliquables.

const LINK_RE = /((?:https?:\/\/|www\.)[^\s,;)]*[^\s,;.)]|[\w.+-]+@[\w-]+(?:\.[\w-]+)+)/g

function renderLinks(text, keyPrefix) {
  return text.split(LINK_RE).map((part, i) => {
    if (i % 2 === 0) return part
    const isEmail = part.includes("@") && !part.startsWith("http")
    const href = isEmail ? `mailto:${part}` : part.startsWith("www.") ? `https://${part}` : part
    return (
      <a
        key={`${keyPrefix}-${i}`}
        href={href}
        className="fr-link"
        {...(isEmail ? {} : { target: "_blank", rel: "noopener noreferrer", title: `${part} - nouvelle fenêtre` })}
      >
        {part}
      </a>
    )
  })
}

function renderInline(text) {
  return text.split(/\*\*(.+?)\*\*/g).map((part, i) =>
    i % 2 === 1 ? <strong key={i}>{renderLinks(part, `b${i}`)}</strong> : <React.Fragment key={i}>{renderLinks(part, `t${i}`)}</React.Fragment>
  )
}

function parseHeading(text) {
  const match = text.match(/^(.*?)\s*\{#([\w-]+)\}$/)
  return match ? { label: match[1], id: match[2] } : { label: text, id: undefined }
}

export default function LegalDocument({ title, subtitle, blocks }) {
  const content = []
  let listItems = []

  const flushList = () => {
    if (!listItems.length) return
    content.push(
      <ul key={`ul-${content.length}`} className="list-disc pl-6 text-gray-700 space-y-1">
        {listItems.map((item, i) => (
          <li key={i} className="leading-relaxed">
            {renderInline(item)}
          </li>
        ))}
      </ul>
    )
    listItems = []
  }

  blocks.forEach((block, index) => {
    if (typeof block === "string" && block.startsWith("- ")) {
      listItems.push(block.slice(2))
      return
    }
    flushList()
    if (typeof block !== "string") {
      content.push(
        <div key={index} className="overflow-x-auto">
          <table className="min-w-full border border-gray-300 text-sm text-gray-700">
            <thead className="bg-gray-100">
              <tr>
                {block.table.head.map((cell, i) => (
                  <th key={i} scope="col" className="border border-gray-300 px-3 py-2 text-left font-semibold text-gray-900">
                    {cell}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {block.table.rows.map((row, r) => (
                <tr key={r}>
                  {row.map((cell, c) =>
                    c === 0 ? (
                      <th key={c} scope="row" className="border border-gray-300 px-3 py-2 align-top text-left font-semibold text-gray-900">
                        {renderInline(cell)}
                      </th>
                    ) : (
                      <td key={c} className="border border-gray-300 px-3 py-2 align-top">
                        {renderInline(cell)}
                      </td>
                    )
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )
    } else if (block.startsWith("## ")) {
      const { label, id } = parseHeading(block.slice(3))
      content.push(
        <h2 key={index} id={id} className="text-2xl font-semibold text-gray-900 !mt-8 !mb-2">
          {label}
        </h2>
      )
    } else if (block.startsWith("### ")) {
      content.push(
        <h3 key={index} className="text-lg font-semibold text-gray-900 !mt-4 !mb-1">
          {block.slice(4)}
        </h3>
      )
    } else {
      content.push(
        <p key={index} className="text-gray-700 leading-relaxed !mb-0">
          {renderInline(block)}
        </p>
      )
    }
  })
  flushList()

  return (
    <div className="w-full max-w-4xl mx-auto px-4 py-8">
      <div className="bg-white rounded-lg shadow-sm p-8 space-y-6">
        <div className="border-b border-gray-200 pb-4">
          <h1 className="text-3xl font-bold text-gray-900">{title}</h1>
          {subtitle && <p className="text-sm text-gray-500 mt-2 !mb-0">{subtitle}</p>}
        </div>
        <div className="max-w-none space-y-4">{content}</div>
      </div>
    </div>
  )
}
