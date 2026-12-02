import { create } from "zustand"

const store = create((set) => ({
  user: null,
  setUser: (user) => set(() => ({ user })),

  collectivity: null,
  setCollectivity: (collectivity) => set(() => ({ collectivity })),
  // Vrai tant que UserLayout n'a pas fini de charger la collectivité sélectionnée (URL, navigateur ou première approuvée)
  isCollectivityLoading: true,
  setIsCollectivityLoading: (isCollectivityLoading) => set(() => ({ isCollectivityLoading })),

  economicActor: null,
  setEconomicActor: (economicActor) => set(() => ({ economicActor })),
  // Vrai si UserLayout n'a pas pu charger l'acteur économique du user (la page Membres propose alors de réessayer)
  economicActorLoadFailed: false,
  setEconomicActorLoadFailed: (economicActorLoadFailed) => set(() => ({ economicActorLoadFailed })),

  userActionRights: [],
  setActionRights: (userActionRights) => set(() => ({ userActionRights }))
}))

export default store
