/** Format a date to YYYY-MM-DD.
 * @param {string} isoDateString - The ISO date string
 * @returns {string} - The formatted date
 * @example
 * formatDateToYYYYMMDD('2021-01-01T00:00:00.000Z') // '2021-01-01'
 */
export function formatDateToYYYYMMDD(isoDateString) {
  const date = new Date(isoDateString)
  const year = date.getFullYear()
  const month = date.getMonth() + 1
  const day = date.getDate()
  const formattedMonth = month < 10 ? `0${month}` : month
  const formattedDay = day < 10 ? `0${day}` : day
  return `${year}-${formattedMonth}-${formattedDay}`
}

/** Formate une date au format français (ex. « 26/11/2026 »), fuseau du navigateur. */
export const formatDateFr = (date) => (date ? new Date(date).toLocaleDateString("fr-FR") : "-")

/** Formate une date calendaire (date saisie sans heure, stockée à minuit UTC) au format français, sans décalage de fuseau.
 * Une chaîne de chiffres est lue comme un nombre de millisecondes ; une valeur illisible est affichée telle quelle. */
export const formatCalendarDateFr = (date) => {
  if (!date) return "-"
  let d = new Date(date)
  if (isNaN(d.getTime()) && /^\d+$/.test(String(date))) d = new Date(Number(date))
  if (isNaN(d.getTime())) return String(date)
  return d.toLocaleDateString("fr-FR", { timeZone: "UTC" })
}

/** Formate une date et une heure au format français (ex. « 26/11/2026 à 16h19 »), fuseau du navigateur. */
export const formatDateTimeFr = (date) => {
  if (!date) return "-"
  const d = new Date(date)
  const time = d.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" }).replace(":", "h")
  return `${d.toLocaleDateString("fr-FR")} à ${time}`
}

/** Formate un nombre au format français (ex. « 120 000 »). */
export const formatNumberFr = (value) => Number(value).toLocaleString("fr-FR")
