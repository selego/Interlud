import "isomorphic-fetch"

import toast from "react-hot-toast"

import { apiURL } from "../config"
import store from "./store"
import { ACCOUNT_INACTIVE_CODE } from "../utils/constants"

// Compte désactivé en cours de session : déconnexion propre, l'app renvoie alors vers la page de connexion
const handleInactiveAccount = (response, res) => {
  if (response.status !== 401 || res?.code !== ACCOUNT_INACTIVE_CODE) return
  API.removeToken()
  API.post("/user/logout").catch(() => {})
  localStorage.removeItem("selectedCollectivityId")
  const { setUser, setCollectivity, setEconomicActor, setActionRights } = store.getState()
  setUser(null)
  setCollectivity(null)
  setEconomicActor(null)
  setActionRights([])
  toast.error(res.code, { id: "compte-desactive" })
}

class api {
  constructor() {
    this.token = ""
  }

  getToken() {
    return this.token
  }

  removeToken() {
    this.token = ""
  }

  setToken(token) {
    this.token = token
  }

  get(path) {
    return new Promise(async (resolve, reject) => {
      try {
        const response = await fetch(`${apiURL}${path}`, {
          mode: "cors",
          method: "GET",
          credentials: "include",
          headers: { "Content-Type": "application/json", Authorization: `JWT ${this.token}` }
        })

        const res = await response.json()
        handleInactiveAccount(response, res)
        // Statut HTTP joint à la réponse (ex. 404 : ressource supprimée)
        resolve({ ...res, status: response.status })
      } catch (e) {
        reject(e)
      }
    })
  }

  put(path, body) {
    return new Promise(async (resolve, reject) => {
      try {
        const response = await fetch(`${apiURL}${path}`, {
          mode: "cors",
          method: "PUT",
          credentials: "include",
          headers: { "Content-Type": "application/json", Authorization: `JWT ${this.token}` },
          body: typeof body === "string" ? body : JSON.stringify(body)
        })

        const res = await response.json()
        handleInactiveAccount(response, res)
        resolve(res)
      } catch (e) {
        reject(e)
      }
    })
  }

  postFormData(path, file) {
    let formData = new FormData()
    console.log("file", file)
    formData.append(file.name, file, file.name)
    return new Promise(async (resolve, reject) => {
      try {
        console.log(`${apiURL}${path}`)
        const response = await fetch(`${apiURL}${path}`, {
          mode: "cors",
          method: "POST",
          credentials: "include",
          headers: {},
          body: formData
        })
        const res = await response.json()
        handleInactiveAccount(response, res)
        console.log("e", res)
        resolve(res)
      } catch (e) {
        console.log("e", e)
        reject(e)
      }
    })
  }

  delete(path) {
    return new Promise(async (resolve, reject) => {
      try {
        const response = await fetch(`${apiURL}${path}`, {
          mode: "cors",
          credentials: "include",
          method: "DELETE",
          headers: { "Content-Type": "application/json", Authorization: `JWT ${this.token}` }
        })
        const res = await response.json()
        handleInactiveAccount(response, res)
        resolve(res)
      } catch (e) {
        reject(e)
      }
    })
  }

  post(path, body) {
    return new Promise(async (resolve, reject) => {
      try {
        const response = await fetch(`${apiURL}${path}`, {
          mode: "cors",
          method: "POST",
          credentials: "include",
          headers: { "Content-Type": "application/json", Authorization: `JWT ${this.token}` },
          body: typeof body === "string" ? body : JSON.stringify(body)
        })

        const res = await response.json()
        handleInactiveAccount(response, res)
        if (response.status !== 200) {
          return reject(res)
        }
        resolve(res)
      } catch (e) {
        reject(e)
      }
    })
  }
  download(path, body) {
    return new Promise(async (resolve, reject) => {
      try {
        const response = await fetch(`${apiURL}${path}`, {
          mode: "cors",
          method: "POST",
          credentials: "include",
          headers: { "Content-Type": "application/json", Authorization: `JWT ${this.token}` },
          body: typeof body === "string" ? body : JSON.stringify(body)
        })

        if (response.status === 401) handleInactiveAccount(response, await response.clone().json().catch(() => null))
        if (response.status !== 200) {
          return reject(response)
        }
        resolve(response)
      } catch (e) {
        reject(e)
      }
    })
  }
}

const API = new api()
export default API
