// Maquette temporaire « fiches d'action » (page statique sans connexion ni API), à supprimer après le choix de la variante.
import React from "react"
import ReactDOM from "react-dom/client"
import { Link, MemoryRouter } from "react-router-dom"
import { Toaster } from "react-hot-toast"
import { startReactDsfr } from "@codegouvfr/react-dsfr/spa"
import "@/index.css"
import api from "@/services/api"
import useStore from "@/services/store"
import Layout from "@/components/Layout"
import ProtoFichesActions from "./index"
import { COLLECTIVITY } from "./data"

startReactDsfr({ defaultColorScheme: "light", Link })

// Aucun appel réseau : l'en-tête réel interroge les notifications au montage
for (const method of ["get", "post", "put", "delete", "postFormData", "download"]) {
  api[method] = async () => ({ ok: true, data: [], total: 0 })
}

// Utilisateur et collectivité fictifs, en mémoire uniquement
useStore.setState({
  user: { _id: "maquette", role: "user", collectivities: [{ id: COLLECTIVITY._id, name: COLLECTIVITY.name, status: "approved", role: "admin" }] },
  collectivity: COLLECTIVITY
})

// Les liens et les boutons de l'en-tête ne mènent nulle part (seul le menu « Mon compte » s'ouvre)
const blockNavigation = (e) => {
  const el = e.target.closest?.("a, header button")
  if (!el || el.matches('header [aria-haspopup="menu"]')) return
  e.preventDefault()
  e.stopPropagation()
}

ReactDOM.createRoot(document.getElementById("root")).render(
  <MemoryRouter initialEntries={[`/actions${window.location.search}`]} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
    <div onClickCapture={blockNavigation}>
      <p className="bg-gray-100 text-gray-600 text-xs text-center py-1.5">Maquette – données fictives – proposition à valider</p>
      <Layout>
        <ProtoFichesActions />
      </Layout>
    </div>
    <Toaster position="top-center" />
  </MemoryRouter>
)
