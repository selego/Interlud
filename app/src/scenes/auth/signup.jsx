import React, { useState } from "react"
import { Link, useNavigate } from "react-router-dom"
import toast from "react-hot-toast"

import store from "@/services/store"
import api from "@/services/api"

const validatePassword = (password) =>
  password.length >= 12 && /[A-Z]/.test(password) && /[a-z]/.test(password) && /[0-9]/.test(password) && /[^A-Za-z0-9]/.test(password) && !/\s/.test(password)

export default () => {
  const [values, setValues] = useState({ name: "", email: "", password: "", confirmPassword: "", entityName: "", last_name: "", first_name: "" })
  const [errors, setErrors] = useState({ email: "", password: "", confirmPassword: "", entityName: "", first_name: "", last_name: "", acceptedTerms: "" })
  const [accountType, setAccountType] = useState("user")
  const [acceptedTerms, setAcceptedTerms] = useState(false)
  // Pas de double inscription sur un double-clic : bouton désactivé pendant l'envoi
  const [isSubmitting, setIsSubmitting] = useState(false)

  const { user, setUser, setActionRights, setCollectivity, setEconomicActor } = store()
  const navigate = useNavigate()

  const send = async () => {
    if (!values.email) return setErrors({ ...errors, email: "Ce champ est requis" })
    if (!values.password) return setErrors({ ...errors, password: "Ce champ est requis" })
    if (!validatePassword(values.password)) return setErrors({ ...errors, password: "Le mot de passe doit contenir au moins 12 caractères, dont une majuscule, une minuscule, un chiffre et un caractère spécial" })
    if (!values.confirmPassword) return setErrors({ ...errors, confirmPassword: "Ce champ est requis" })
    if (values.password !== values.confirmPassword) return setErrors({ ...errors, confirmPassword: "Les mots de passe ne correspondent pas" })
    if (!values.first_name) return setErrors({ ...errors, first_name: "Ce champ est requis" })
    if (!values.last_name) return setErrors({ ...errors, last_name: "Ce champ est requis" })
    if (!values.entityName.trim() && accountType === "economic_actor") return setErrors({ ...errors, entityName: "Ce champ est requis" })
    if (!acceptedTerms) return setErrors({ ...errors, acceptedTerms: "Vous devez accepter les conditions d'utilisation" })

    const payload = {
      email: values.email,
      password: values.password,
      role: accountType,
      name: `${values.first_name} ${values.last_name}`,
      rgpd_accepted: true
    }

    if (accountType === "economic_actor") {
      payload.economic_actor_name = values.entityName.trim()
    }

    try {
      setIsSubmitting(true)
      const { ok, code, user, token } = await api.post(`/user/signup`, payload)
      if (!ok) return toast.error(code || "Une erreur est survenue")
      if (token) api.setToken(token)
      if (user) setUser(user)
      setActionRights(null)
      setCollectivity(null)
      setEconomicActor(null)
    } catch (error) {
      toast.error(error.code || "Une erreur est survenue")
    } finally {
      setIsSubmitting(false)
    }
  }

  if (user) navigate("/")

  return (
    <div className="relative overflow-hidden flex items-center justify-center py-8 px-4 sm:px-6 lg:px-8">
      <div className="max-w-md w-full space-y-8">
        <div className="text-center">
          <h2 className="text-3xl font-bold text-gray-900 mb-2">Créer un compte</h2>
          <p className="text-sm text-gray-600">Rejoignez InTerLUD+ dès maintenant</p>
        </div>

        <div className="bg-white rounded-2xl shadow-xl p-8 space-y-6">
          <div className="space-y-2">
            <p className="text-sm font-semibold text-gray-700">Je suis :</p>
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                className={`w-full px-4 py-2 text-sm font-medium border rounded-lg transition-colors ${
                  accountType === "user" ? "bg-primary-green text-white border-primary-green" : "bg-white text-gray-600 border-gray-200 hover:border-gray-300"
                }`}
                onClick={() => setAccountType("user")}
              >
                Acteur public
              </button>
              <button
                type="button"
                className={`w-full px-4 py-2 text-sm font-medium border rounded-lg transition-colors ${
                  accountType === "economic_actor" ? "bg-primary-green text-white border-primary-green" : "bg-white text-gray-600 border-gray-200 hover:border-gray-300"
                }`}
                onClick={() => setAccountType("economic_actor")}
              >
                Acteur économique
              </button>
            </div>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault()
              send()
            }}
          >
            {accountType === "economic_actor" && (
              <div className="mb-6">
                <label htmlFor="entityName" className="block text-sm font-medium text-gray-700 mb-2">
                  Nom de votre structure <span className="text-red-500">*</span>
                </label>
                <input
                  className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary-green focus:border-transparent transition-all"
                  type="text"
                  id="entityName"
                  value={values.entityName}
                  onChange={(e) => setValues({ ...values, entityName: e.target.value })}
                  placeholder="Entreprise, transporteur, commerce…"
                  maxLength={100}
                  required={accountType === "economic_actor"}
                />
                {errors.entityName && <p className="text-sm text-red-500 mt-1">{errors.entityName}</p>}
              </div>
            )}

            <div className="flex gap-4">
              <div className="mb-6">
                <label htmlFor="last_name" className="block text-sm font-medium text-gray-700 mb-2">
                  Nom <span className="text-red-500">*</span>
                </label>
                <input
                  className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary-green focus:border-transparent transition-all"
                  name="last_name"
                  type="text"
                  id="last_name"
                  value={values.last_name}
                  onChange={(e) => setValues({ ...values, last_name: e.target.value })}
                  placeholder="Votre nom"
                  required
                />
                {errors.last_name && <p className="text-sm text-red-500 mt-1">{errors.last_name}</p>}
              </div>
              <div className="mb-6">
                <label htmlFor="first_name" className="block text-sm font-medium text-gray-700 mb-2">
                  Prénom <span className="text-red-500">*</span>
                </label>
                <input
                  className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary-green focus:border-transparent transition-all"
                  name="first_name"
                  type="text"
                  id="first_name"
                  value={values.first_name}
                  onChange={(e) => setValues({ ...values, first_name: e.target.value })}
                  placeholder="Votre prénom"
                  required
                />
                {errors.first_name && <p className="text-sm text-red-500 mt-1">{errors.first_name}</p>}
              </div>
            </div>

            <div className="mb-6">
              <label htmlFor="email" className="block text-sm font-medium text-gray-700 mb-2">
                Adresse e-mail <span className="text-red-500">*</span>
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
              {errors.email && <p className="text-sm text-red-500 mt-1">{errors.email}</p>}
            </div>

            <div className="mb-6">
              <label htmlFor="password" className="block text-sm font-medium text-gray-700 mb-2">
                Mot de passe <span className="text-red-500">*</span>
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
              <p className="text-xs text-gray-500 mt-1">Au moins 12 caractères, avec une majuscule, une minuscule, un chiffre et un caractère spécial.</p>
              {errors.password && <p className="text-sm text-red-500 mt-1">{errors.password}</p>}
            </div>

            <div className="mb-6">
              <label htmlFor="confirmPassword" className="block text-sm font-medium text-gray-700 mb-2">
                Confirmer le mot de passe <span className="text-red-500">*</span>
              </label>
              <input
                className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary-green focus:border-transparent transition-all"
                name="confirmPassword"
                type="password"
                id="confirmPassword"
                value={values.confirmPassword}
                onChange={(e) => setValues({ ...values, confirmPassword: e.target.value })}
                placeholder="••••••••"
                required
              />
              {errors.confirmPassword && <p className="text-sm text-red-500 mt-1">{errors.confirmPassword}</p>}
            </div>

            <div className="mb-6">
              <label className="flex items-start cursor-pointer">
                <input
                  type="checkbox"
                  className="mt-1 mr-3 h-4 w-4 border-gray-300 rounded focus:ring-primary-green"
                  style={{ accentColor: "#2DAC6A" }}
                  checked={acceptedTerms}
                  onChange={(e) => {
                    setAcceptedTerms(e.target.checked)
                    if (errors.acceptedTerms) setErrors({ ...errors, acceptedTerms: "" })
                  }}
                />
                <span className="text-sm text-gray-700">
                  J'accepte les{" "}
                  <Link to="/conditions" className="text-primary-green hover:underline" target="_blank">
                    conditions d'utilisation
                  </Link>
                  {" "}et la{" "}
                  <Link to="/politique" className="text-primary-green hover:underline" target="_blank">
                    politique de confidentialité
                  </Link>
                  {" "}<span className="text-red-500">*</span>
                </span>
              </label>
              {errors.acceptedTerms && <p className="text-sm text-red-500 mt-1 ml-7">{errors.acceptedTerms}</p>}
            </div>

            <button type="submit" disabled={isSubmitting} className="button-primary w-full disabled:opacity-50">
              {isSubmitting ? "Création du compte..." : "Créer mon compte"}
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

          <div className="text-center">
            <p className="text-sm text-gray-600">
              Vous avez déjà un compte ? &nbsp;
              <Link className="text-primary-green hover:text-primary-green font-medium transition-colors" to="/auth">
                Se connecter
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
