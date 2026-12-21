import { useEffect, useRef, useState } from "react"
import { BrowserRouter, Navigate, Outlet, Route, Routes, useNavigate, useSearchParams, useLocation } from "react-router-dom"
import { Toaster } from "react-hot-toast"
import * as Sentry from "@sentry/browser"
import toast from "react-hot-toast"

import Auth from "@/scenes/auth"
import Home from "@/scenes/home"
import Actions from "@/scenes/actions"
import AdminAction from "@/scenes/admin/action"
import AdminCollectivity from "@/scenes/admin/collectivity"
import AdminIndicator from "@/scenes/admin/indicator"
import Collectivity from "@/scenes/collectivity"
import Settings from "@/scenes/settings"
import Notification from "@/scenes/notification"
import GeneralData from "@/scenes/general-data"
import AdminUsers from "@/scenes/admin/users"
import AdminEconomicActors from "@/scenes/admin/economic-actors"
import AdminSuivi from "@/scenes/admin/suivi"
import AdminEconomicActorQuestions from "@/scenes/admin/economic-actor-questions"
import AdminFaq from "@/scenes/admin/faq"
import AdminResources from "@/scenes/admin/resources"
import EconomicActor from "@/scenes/economic-actor"
import Questionnaire from "@/scenes/questionnaire"
import Resources from "@/scenes/resources"
import NotFound from "@/scenes/not-found"
import Conditions from "@/scenes/confidentiality/conditions"
import Politique from "@/scenes/confidentiality/politique"
import Mentions from "@/scenes/confidentiality/mentions"
import Faq from "@/scenes/faq"
import Contact from "@/scenes/contact"
import Layout from "@/components/Layout"
import Loader from "@/components/loader"
import RgpdModal from "@/components/RgpdModal"
import CookieBanner from "@/components/CookieBanner"

import useStore from "@/services/store"
import api from "@/services/api"

import { environment, SENTRY_URL } from "./config"

if (environment === "production" && SENTRY_URL) {
  Sentry.init({ dsn: SENTRY_URL, environment: "app" })
}

function ScrollToTop() {
  const { pathname } = useLocation()
  useEffect(() => {
    window.scrollTo(0, 0)
  }, [pathname])
  return null
}

export default function App() {
  return (
    <BrowserRouter>
      <ScrollToTop />
      {/* Avant les routes : premier élément atteint au clavier, tant qu'il est affiché */}
      <CookieBanner />
      <Routes>
        <Route element={<AuthLayout />}>
          <Route path="/auth/*" element={<Auth />} />
        </Route>
        <Route element={<PublicLayout />}>
          <Route path="/conditions" element={<Conditions />} />
          <Route path="/politique" element={<Politique />} />
          <Route path="/cgu" element={<Conditions />} />
          <Route path="/politique-de-confidentialite" element={<Politique />} />
          <Route path="/mentions-legales" element={<Mentions />} />
          <Route path="/faq" element={<Faq />} />
          <Route path="/contact" element={<Contact />} />
        </Route>
        <Route element={<UserLayout />}>
          <Route path="/" element={<Home />} />
          <Route path="/actions/*" element={<Actions />} />
          <Route path="/notifications" element={<Notification />} />
          <Route path="/admin/users/*" element={<AdminUsers />} />
          <Route path="/recherche" element={<div>Page de recherche</div>} />
          <Route path="/settings" element={<Settings />} />
          <Route path="/collectivity/*" element={<Collectivity />} />
          <Route path="/economic-actor" element={<EconomicActor />} />
          <Route path="/questionnaire" element={<Questionnaire />} />
          <Route path="/ressources" element={<Resources />} />
          <Route path="/a-propos" element={<div>À propos</div>} />
          <Route path="/admin/action/*" element={<AdminAction />} />
          <Route path="/admin/collectivity/*" element={<AdminCollectivity />} />
          <Route path="/admin/indicator/*" element={<AdminIndicator />} />
          <Route path="/admin/economic-actors/*" element={<AdminEconomicActors />} />
          <Route path="/admin/suivi" element={<AdminSuivi />} />
          <Route path="/admin/economic-actor-questions/*" element={<AdminEconomicActorQuestions />} />
          <Route path="/admin/faq/*" element={<AdminFaq />} />
          <Route path="/admin/resources" element={<AdminResources />} />
          <Route path="/general-data" element={<GeneralData />} />
        </Route>
        <Route path="*" element={<NotFound />} />
      </Routes>
      <Toaster position="top-center" />
    </BrowserRouter>
  )
}

const AuthLayout = () => {
  const { user } = useStore()
  if (user) return <Navigate to="/" replace={true} />
  return (
    <Layout>
      <Outlet />
    </Layout>
  )
}

const PublicLayout = () => {
  return (
    <Layout>
      <Outlet />
    </Layout>
  )
}

const UserLayout = () => {
  const [loading, setLoading] = useState(true)
  const [searchParams, setSearchParams] = useSearchParams()
  const { user, setUser, setCollectivity, setIsCollectivityLoading, setEconomicActor, setEconomicActorLoadFailed, setActionRights } = useStore()
  
  async function fetchUser() {
    try {
      const { ok, token, user, userActionRights } = await api.get("/user/signin_token")
      if (!ok) {
        setUser(null)
        return
      }
      api.setToken(token)
      setActionRights(userActionRights || [])
      setUser(user)
    } catch (e) {
      console.log(e)
      setUser(null)
    } finally {
      setLoading(false)
    }
  }

  // Numéro du chargement de collectivité en cours : seule la dernière requête écrit (store, navigateur), une réponse tardive est ignorée
  const collectivityRequestRef = useRef(0)

  // Retire seulement collectivityId de l'URL (les autres paramètres, ex. onglet, restent), sans nouvelle entrée d'historique
  const clearCollectivityParam = () => {
    const next = new URLSearchParams(searchParams)
    next.delete("collectivityId")
    setSearchParams(next, { replace: true })
  }

  const loadCollectivity = async (requestId) => {
    const isActive = () => collectivityRequestRef.current === requestId
    const approvedIds = (user.collectivities || []).filter((c) => c.status === "approved").map((c) => c.id)
    // Hors admin plateforme, seule une collectivité dont l'utilisateur est membre approuvé est ouverte (ex. sélection d'un autre compte restée dans le navigateur)
    const isAllowed = (id) => user.role === "admin" || approvedIds.includes(id)
    const collectivityIdFromUrl = isAllowed(searchParams.get("collectivityId")) ? searchParams.get("collectivityId") : null
    let savedCollectivityId = localStorage.getItem("selectedCollectivityId")
    if (savedCollectivityId && !isAllowed(savedCollectivityId)) {
      localStorage.removeItem("selectedCollectivityId")
      savedCollectivityId = null
    }
    const requestedId = collectivityIdFromUrl || savedCollectivityId
    // Collectivité demandée (URL ou navigateur), puis repli sur les collectivités approuvées, chacune essayée une seule fois
    const candidateIds = [...new Set([collectivityIdFromUrl, savedCollectivityId, ...approvedIds].filter(Boolean))]

    for (const id of candidateIds) {
      let res = null
      try {
        res = await api.get(`/collectivity/${id}`)
      } catch (error) {
        console.error(error)
      }
      if (!isActive()) return
      if (res?.ok) {
        localStorage.setItem("selectedCollectivityId", id)
        setCollectivity(res.data)
        // Remplace l'entrée de l'historique : le retour arrière ne rouvre pas l'URL de sélection
        if (searchParams.get("collectivityId")) clearCollectivityParam()
        return
      }
      // Erreur serveur ou réseau : la collectivité existe peut-être, on garde la sélection sans repli
      if (res?.status !== 404) {
        toast.error(res?.code || "Erreur lors de la récupération de la collectivité")
        // URL de sélection retirée : choisir à nouveau la même collectivité relance le chargement
        if (searchParams.get("collectivityId")) clearCollectivityParam()
        return
      }
      // Absence confirmée (supprimée) : on l'oublie et on essaie la suivante
      if (id === requestedId) toast.error("Collectivité introuvable")
      if (id === localStorage.getItem("selectedCollectivityId")) localStorage.removeItem("selectedCollectivityId")
    }
    // Aucune collectivité disponible : état final, les pages affichent leur message
    setCollectivity(null)
  }

  const loadEconomicActor = async () => {
    if (!user) return
    try {
      const { ok, data, code } = await api.get(`/economic_actor/${user.economic_actor_id}`)
      if (!ok) {
        setEconomicActorLoadFailed(true)
        return toast.error(code || "Erreur lors de la récupération de l'acteur économique")
      }
      setEconomicActorLoadFailed(false)
      setEconomicActor(data)
    } catch (error) {
      setEconomicActorLoadFailed(true)
      toast.error(error?.code || "Erreur lors de la récupération de l'acteur économique")
    }
  }

  useEffect(() => {
    fetchUser()
  }, [])

  useEffect(() => {
    if (!user) return
    if (user.role === "economic_actor") loadEconomicActor()
    const requestId = ++collectivityRequestRef.current
    setIsCollectivityLoading(true)
    // Fin du chargement de la collectivité, réussi ou non : les pages passent du squelette à leur contenu ou à leur état vide
    loadCollectivity(requestId).finally(() => {
      if (collectivityRequestRef.current === requestId) setIsCollectivityLoading(false)
    })
    // Nouvelle sélection (URL) ou démontage : la requête en cours n'écrit plus rien
    return () => {
      collectivityRequestRef.current++
    }
  }, [user, searchParams])

  if (loading) return <Loader />

  if (!user) return <Navigate to="/auth" replace={true} />

  return (
    <Layout>
      <RgpdModal />
      <Outlet />
    </Layout>
  )
}
