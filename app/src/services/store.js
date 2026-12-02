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

  userActionRights: [],
  setActionRights: (userActionRights) => set(() => ({ userActionRights }))
}))

export default store
