// Maquette « fiches d'action » : harnais (sélecteur de variantes). Seul main.jsx (page statique /maquettes/…) importe ce dossier.
// ?v=1|2|3 choisit la variante ; ?capture=1 masque le sélecteur (captures d'écran).
import React, { useLayoutEffect, useEffect, useRef, useState } from "react"
import { useSearchParams } from "react-router-dom"
import "./picker.css"
import { ListePage } from "./shared"
import NewActionGrille from "./variant-grille"
import NewActionInfo from "./variant-info"
import NewActionObjectif from "./variant-objectif"

const VARIANTS = [
  { name: "Grille de cartes", modal: NewActionGrille },
  { name: "Info à la demande", modal: NewActionInfo },
  { name: "Par objectif", modal: NewActionObjectif }
]

export default function ProtoFichesActions() {
  const [searchParams] = useSearchParams()
  const requested = parseInt(searchParams.get("v"), 10)
  const [current, setCurrent] = useState(requested >= 1 && requested <= VARIANTS.length ? requested - 1 : 0)
  const [mountKey, setMountKey] = useState(0)
  const [ready, setReady] = useState(false)
  const pickerRef = useRef(null)
  const itemRefs = useRef([])
  const highlightRef = useRef(null)
  const capture = searchParams.get("capture") === "1"

  const setActive = (i) => {
    if (i < 0 || i >= VARIANTS.length) return
    setCurrent(i)
    setMountKey((k) => k + 1)
    const url = new URL(window.location)
    url.searchParams.set("v", i + 1)
    window.history.replaceState(window.history.state, "", url)
  }

  const moveHighlight = () => {
    const el = itemRefs.current[current]
    if (!el || !highlightRef.current) return
    highlightRef.current.style.width = el.offsetWidth + "px"
    highlightRef.current.style.transform = `translateX(${el.offsetLeft}px)`
  }

  useLayoutEffect(moveHighlight, [current, capture])

  useEffect(() => {
    const id = requestAnimationFrame(() => requestAnimationFrame(() => setReady(true)))
    window.addEventListener("resize", moveHighlight)
    return () => {
      cancelAnimationFrame(id)
      window.removeEventListener("resize", moveHighlight)
    }
  }, [current])

  useEffect(() => {
    const onKey = (e) => {
      if (/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) || e.target.isContentEditable) return
      if (e.metaKey || e.ctrlKey || e.altKey) return
      // Pas de changement de variante pendant qu'une fenêtre ou le panneau est ouvert
      if (document.querySelector('[role="dialog"], [role="complementary"]')) return
      const num = parseInt(e.key, 10)
      if (num >= 1 && num <= VARIANTS.length) setActive(num - 1)
      else if (e.key === "ArrowRight") setActive((current + 1) % VARIANTS.length)
      else if (e.key === "ArrowLeft") setActive((current - 1 + VARIANTS.length) % VARIANTS.length)
      else if (e.key === "r" || e.key === "R") setMountKey((k) => k + 1)
    }
    document.addEventListener("keydown", onKey)
    return () => document.removeEventListener("keydown", onKey)
  }, [current])

  return (
    <>
      <ListePage key={`${current}-${mountKey}`} NewActionModal={VARIANTS[current].modal} />
      {!capture && (
        <nav ref={pickerRef} className="proto-picker" aria-label="Prototype variants" {...(ready ? { "data-ready": "" } : {})}>
          <span ref={highlightRef} className="proto-picker-highlight" aria-hidden="true"></span>
          {VARIANTS.map((v, i) => (
            <button
              key={v.name}
              ref={(el) => (itemRefs.current[i] = el)}
              className="proto-picker-item"
              {...(i === current ? { "data-active": "", "aria-current": "true" } : {})}
              onClick={() => setActive(i)}
            >
              {v.name}
            </button>
          ))}
          <span className="proto-picker-divider" aria-hidden="true"></span>
          <button className="proto-picker-item proto-picker-replay" aria-label="Replay animation (R)" onClick={() => setMountKey((k) => k + 1)}>
            ↻
          </button>
        </nav>
      )}
    </>
  )
}
