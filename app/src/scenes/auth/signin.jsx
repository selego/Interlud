import React, { useState, useEffect } from "react"
import { Link, useNavigate, useSearchParams } from "react-router-dom"
import store from "@/services/store"
import toast from "react-hot-toast"
import api from "@/services/api"
import { apiURL } from "@/config"

export default () => {
  const [values, setValues] = useState({ email: "", password: "" })
  const [isLoggingIn, setIsLoggingIn] = useState(false)
  const { user, setUser, setCollectivity, setActionRights, setEconomicActor } = store()
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()

  useEffect(() => {
    if (!searchParams.get("sso_error")) return
    toast.error(searchParams.get("sso_error"))
    setSearchParams({}, { replace: true })
  }, [])

  const login = async () => {
    if (isLoggingIn) return
    setIsLoggingIn(true)
    try {
      const { ok, code, user, token, userActionRights, collectivity, economicActor } = await api.post(`/user/signin`, values)
      if (!ok) return toast.error(code || "Une erreur est survenue")
      if (token) api.setToken(token)
      if (user) setUser(user)
      if (userActionRights) setActionRights(userActionRights)
      if (collectivity) setCollectivity(collectivity)
      if (economicActor) setEconomicActor(economicActor)
      // Nouvelle session : la sélection d'un compte précédent sur ce navigateur est remplacée
      if (collectivity) localStorage.setItem("selectedCollectivityId", collectivity._id)
      else localStorage.removeItem("selectedCollectivityId")
    } catch (error) {
      toast.error(error.code || "Une erreur est survenue")
    } finally {
      setIsLoggingIn(false)
    }
  }

  if (user) navigate("/")

  return (
    <div className="relative overflow-hidden flex items-center justify-center py-8 px-4 sm:px-6 lg:px-8">
      <div className="max-w-md w-full space-y-8">
        <div className="text-center">
          <h2 className="text-3xl font-bold text-gray-900 mb-2">Connexion</h2>
          <p className="text-sm text-gray-600">Accédez à votre espace InTerLUD+</p>
        </div>

        <div className="bg-white rounded-2xl shadow-xl p-8 space-y-6">
          <form
            onSubmit={(e) => {
              e.preventDefault()
              login()
            }}
          >
            <div className="mb-6">
              <label htmlFor="email" className="block text-sm font-medium text-gray-700 mb-2">
                Adresse e-mail
              </label>
              <input
                className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary-green focus:border-transparent transition-all"
                name="email"
                type="email"
                id="email"
                value={values.email}
                onChange={(e) => setValues({ ...values, email: e.target.value })}
                placeholder="votre@email.fr"
                required
              />
            </div>

            <div className="mb-4">
              <label htmlFor="password" className="block text-sm font-medium text-gray-700 mb-2">
                Mot de passe
              </label>
              <input
                className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary-green focus:border-transparent transition-all"
                name="password"
                type="password"
                id="password"
                value={values.password}
                onChange={(e) => setValues({ ...values, password: e.target.value })}
                placeholder="••••••••"
                required
              />
            </div>

            <div className="text-right mb-6">
              <Link to="/auth/forgot" className="text-sm text-primary-green hover:text-primary-green transition-colors">
                Mot de passe oublié ?
              </Link>
            </div>

            <button type="submit" disabled={isLoggingIn} className="button-primary w-full disabled:opacity-70 disabled:cursor-not-allowed">
              {isLoggingIn ? "Connexion…" : "Se connecter"}
            </button>
          </form>

          <div className="relative my-6">
            <div className="absolute inset-0 flex items-center">
              <div className="w-full border-t border-gray-300"></div>
            </div>
            <div className="relative flex justify-center text-sm">
              <span className="px-2 bg-white text-gray-500">Ou</span>
            </div>
          </div>

          <button
            type="button"
            onClick={() => (window.location.href = `${apiURL}/user/sso/joptimiz`)}
            className="w-full px-4 py-3 border border-gray-300 rounded-lg text-sm font-medium text-gray-700 hover:bg-gray-50 transition-all"
          >
            Se connecter avec un compte InTerLUD+
          </button>

          <div className="text-center">
            <p className="text-sm text-gray-600">
              Vous n'avez pas encore de compte ? &nbsp;
              <Link className="text-primary-green hover:text-primary-green font-medium transition-colors" to="/auth/signup">
                Créer un compte
              </Link>
            </p>
          </div>
        </div>

        <div className="bg-blue-50 border-l-4 border-secondary-green rounded-lg p-4">
          <div className="flex">
            <div className="flex-shrink-0">
              <svg className="h-5 w-5 text-secondary-green" fill="currentColor" viewBox="0 0 20 20">
                <path
                  fillRule="evenodd"
                  d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-7-4a1 1 0 11-2 0 1 1 0 012 0zM9 9a1 1 0 000 2v3a1 1 0 001 1h1a1 1 0 100-2v-3a1 1 0 00-1-1H9z"
                  clipRule="evenodd"
                />
              </svg>
            </div>
            <div className="ml-3">
              <p className="text-sm text-primary-green">Accédez aux outils et ressources pour la logistique urbaine durable</p>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
