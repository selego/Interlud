import { useParams, useNavigate } from "react-router-dom";
import { useState, useEffect } from "react";
import { FiInfo, FiBarChart2, FiSave, FiTrash2, FiArrowLeft } from "react-icons/fi";
import api from "@/services/api"
import toast from "react-hot-toast"
import Select from "@/components/Select"
import { SkeletonList } from "@/components/Skeleton"
import Loader from "@/components/loader"
import LoadError from "@/components/LoadError"

export default function View() {
  const navigate = useNavigate();
    const {id} = useParams()
    const [activeTab, setActiveTab] = useState("info")
    const [indicator, setIndicator] = useState({
      name: "",
      description: "",
      value_unit: "",
      value_type: "",
      value_possibilities: [],
      indicator_category_id: "",
      indicator_category_name: "",
      indicator_sub_category_id: "",
      indicator_sub_category_name: "",
      linked_action_name: ""
    });

    // Échec du chargement initial : message et « Réessayer » au lieu du chargement sans fin
    const [loadFailed, setLoadFailed] = useState(false)

    const getIndicator = async () => {
      setLoadFailed(false)
      try {
        const { ok, data, code } = await api.get(`/indicator/${id}`);
        if (!ok) {
          setLoadFailed(true)
          return toast.error(code || "Une erreur est survenue")
        }
        setIndicator(data)
      } catch (error) {
        setLoadFailed(true)
        toast.error(error?.code || "Une erreur est survenue")
      }
    };

    useEffect(() => {
        getIndicator()
    }, [id])

  // Formulaire vide tant que l'indicateur n'est pas chargé : chargement, pour ne pas enregistrer des champs vides par erreur
  if (!indicator._id) return loadFailed ? <LoadError onRetry={getIndicator} backTo="/admin/indicator" /> : <Loader />

  return (
    <div className="w-full max-w-7xl mx-auto px-4 py-8">            
      <div className="mb-6">
        <div className="flex items-center gap-2 text-sm text-gray-600 mb-2">
          <button
            onClick={() => navigate("/admin/indicator")}
            className="hover:text-primary-green transition-colors"
          >
            Indicateurs
          </button>
          <span>/</span>
          <span className="text-gray-900 font-medium truncate max-w-[150px]">
            {indicator.name}
          </span>
        </div>
        <div className="flex items-center gap-3">
          <button
            onClick={() => navigate(-1)}
            className="p-2 rounded-full hover:bg-gray-100 text-gray-600 hover:text-primary-green transition-colors"
            aria-label="Revenir à la page précédente"
          >
            <FiArrowLeft size={18} />
          </button>
          <h1 className="text-2xl md:text-3xl font-bold tracking-tight">
            {indicator.name || "Détails de l'indicateur"}
          </h1>
        </div>
      </div>

            {/* Tabs Navigation */}
            <div className="flex border-b border-gray-200 mb-6">
              <button
                className={`px-6 py-3 text-sm font-semibold transition-all flex items-center gap-2 ${
                  activeTab === "info" 
                    ? "text-primary-green border-b-2 border-primary-green" 
                    : "text-gray-500 hover:text-primary-green border-b-2 border-transparent"
                }`}
                onClick={() => setActiveTab("info")}
              >
                <FiInfo size={16} />
                Informations
              </button>

              <button
                className={`px-6 py-3 text-sm font-semibold transition-all flex items-center gap-2 ${
                  activeTab === "values" 
                    ? "text-primary-green border-b-2 border-primary-green" 
                    : "text-gray-500 hover:text-primary-green border-b-2 border-transparent"
                }`}
                onClick={() => setActiveTab("values")}
              >
                <FiBarChart2 size={16} />
                Suivi des valeurs
              </button>
            </div>

            <div>
              {activeTab === "info" &&  <InfoTab indicator={indicator} setIndicator={setIndicator} />}
              {activeTab === "values" && <ValueIndicator indicator={indicator} />}
            </div>

          </div>
    );
}

function InfoTab({ indicator, setIndicator }) {
  const [principalCategories, setPrincipalCategories] = useState([])
  const [subCategories, setSubCategories] = useState([])
  const navigate = useNavigate()

  const fetchPrincipalCategories = async () => {
    try {
      const { ok, data, code } = await api.post(`/indicator_category/search`, { type: "principal" });
      if (!ok) return toast.error(code || "Une erreur est survenue")
      setPrincipalCategories(data)
    } catch (error) {
      toast.error(error?.code || "Une erreur est survenue")
    }
  }

  const fetchSubCategories = async () => {
    try {
      const { ok, data, code } = await api.post(`/indicator_category/search`, { type: "sub" });
      if (!ok) return toast.error(code || "Une erreur est survenue")
      setSubCategories(data)
    } catch (error) {
      toast.error(error?.code || "Une erreur est survenue")
    }
  }

  const handleDelete = async () => {
    try {
      if (!confirm("Êtes-vous sûr de vouloir supprimer cet indicateur?")) return
      const { ok, data, code } = await api.delete(`/indicator/${indicator._id}`);
      if (!ok) return toast.error(code || "Une erreur est survenue")
      toast.success("Indicateur supprimé !")
      navigate("/admin/indicator")
    } catch (error) {
      toast.error(error?.code || "Une erreur est survenue")
    }
  }

  // Pas de double enregistrement sur un double-clic : bouton désactivé pendant l'envoi
  const [isSaving, setIsSaving] = useState(false)
  const handleSave = async () => {
    try {
      setIsSaving(true)
      const { ok, data, code } = await api.put(`/indicator/${indicator._id}`, indicator);
      if (!ok) return toast.error(code || "Une erreur est survenue")
      toast.success("Indicateur sauvegardé !")
    } catch (error) {
      toast.error(error?.code || "Une erreur est survenue")
    } finally {
      setIsSaving(false)
    }
  }

  useEffect(() => {
    fetchPrincipalCategories()
    fetchSubCategories()
  }, [])

  return (
    <div className="space-y-6">
      {/* Informations générales */}
      <div className="space-y-4 card-shadow">
        <h2 className="text-lg font-semibold text-gray-900 pb-2 border-b">
          Informations générales
        </h2>
        
        <div>
          <label className="block text-sm font-medium mb-2">Nom de l'indicateur</label>
          <input
            type="text"
            value={indicator.name || ""}
            onChange={(e) => setIndicator({...indicator, name: e.target.value})}
            className="w-full input-primary"
          />
        </div>

        <div className="grid grid-cols-3 gap-4">
          <div>
            <label className="block text-sm font-medium mb-2">Unité de mesure</label>
            <input
              type="text"
              value={indicator.value_unit || ""}
              onChange={(e) => setIndicator({...indicator, value_unit: e.target.value})}
              className="w-full input-primary"
            />
          </div>

          <div>
            <label className="block text-sm font-medium mb-2">Type de valeur</label>
            <Select
              value={indicator.value_type || ""}
              onChange={(value) => setIndicator({...indicator, value_type: value})}
              options={[
                { value: "number", label: "Nombre" },
                { value: "text", label: "Texte" },
                { value: "radio", label: "Choix unique" },
                { value: "checkbox", label: "Choix multiples" }
              ]}
            />
          </div>

          <div>
            <label className="block text-sm font-medium mb-2">Catégorie principale</label>
            <Select
              value={indicator.indicator_category_id || ""}
              selectedLabel={indicator.indicator_category_name}
              onChange={(value) => {
                const selectedCategory = principalCategories.find(cat => cat._id === value);
                setIndicator({ ...indicator, indicator_category_id: value, indicator_category_name: selectedCategory?.name });
              }}
              options={[
                { value: "", label: "Sélectionner" },
                ...principalCategories.map((cat) => ({
                  value: cat._id,
                  label: cat.name
                }))
              ]}
            />
          </div>
        </div>

        {(indicator.value_type === "checkbox" || indicator.value_type === "radio") && (
          <div>
            <label className="block text-sm font-medium mb-2">Options disponibles</label>
            <div className="space-y-2">
              {(indicator.value_possibilities || []).map((option, index) => (
                <div key={index} className="flex items-center gap-2">
                  <input
                    type="text"
                    value={option}
                    onChange={(e) => {
                      setIndicator({ ...indicator, value_possibilities: (indicator.value_possibilities || []).map((option, i) => i === index ? e.target.value : option) });
                    }}
                    className="flex-1 input-primary"
                    placeholder={`Option ${index + 1}`}
                  />
                  <button
                    type="button"
                    onClick={() => {
                      setIndicator({...indicator, value_possibilities: [...(indicator.value_possibilities || []).filter((_, i) => i !== index)]});
                    }}
                    className="px-3 py-2 text-red-600 hover:bg-red-50 rounded-lg transition-colors"
                  >
                    <FiTrash2 size={16} />
                  </button>
                </div>
              ))}
              <button
                type="button"
                onClick={() => {
                  setIndicator({...indicator, value_possibilities: [...(indicator.value_possibilities || []), ""]});
                }}
                className="px-4 py-2 text-primary-green hover:bg-primary-green/10 rounded-lg border border-primary-green transition-colors"
              >
                Ajouter une option
              </button>
            </div>
          </div>
        )}

        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className="block text-sm font-medium mb-2">Sous-catégorie</label>
            <Select
              value={indicator.indicator_sub_category_id || ""}
              selectedLabel={indicator.indicator_sub_category_name}
              onChange={(value) => {
                const selectedCategory = subCategories.find(cat => cat._id === value);
                setIndicator({ ...indicator, indicator_sub_category_id: value, indicator_sub_category_name: selectedCategory?.name });
              }}
              options={[
                { value: "", label: "Sélectionner" },
                ...subCategories.map((cat) => ({
                  value: cat._id,
                  label: cat.name
                }))
              ]}
            />
          </div>

          <div>
            <label className="block text-sm font-medium mb-2">Action liée</label>
            <div className="w-full input-primary bg-gray-50">
              {indicator.linked_action_name || "Aucune action"}
            </div>
          </div>
        </div>

        <div>
          <label className="block text-sm font-medium mb-2">Description</label>
          <textarea
            value={indicator.description || ""}
            onChange={(e) => setIndicator({...indicator, description: e.target.value})}
            rows="4"
            className="w-full input-primary rounded-lg"
          />
        </div>

        {/* Footer actions dans la card */}
        <div className="pt-4 mt-4 border-t border-light-border flex items-center justify-end gap-3">
          <button 
            onClick={handleDelete} 
            className="button-primary bg-red-600 inline-flex items-center gap-2"
          >
            Supprimer
          </button>
          
          <button 
            onClick={handleSave} 
            disabled={isSaving}
            className="button-primary inline-flex items-center gap-2 disabled:opacity-60"
          >
            {isSaving ? "Enregistrement..." : "Enregistrer"}
          </button>
        </div>
      </div>
    </div>
  )
}

function ValueIndicator({ indicator }) {
  // null tant que la recherche n'a pas répondu : « aucune valeur » seulement une fois le chargement terminé
  const [valueIndicators, setValueIndicators] = useState(null)

  const fetchValueIndicators = async () => {
    try {
      const { ok, data, code } = await api.post(`/indicator_value/search`, { indicator_id: indicator._id, limit: 10000 });
      if (!ok) return toast.error(code || "Une erreur est survenue")
      setValueIndicators(data)
    } catch (error) {
      toast.error(error?.code || "Une erreur est survenue")
    } finally {
      // Échec de la recherche : on sort du chargement (état vide après le toast d'erreur)
      setValueIndicators((current) => current ?? [])
    }
  }

  useEffect(() => {
    if (indicator._id) {
      fetchValueIndicators()
    }
  }, [indicator._id])

  const formatValue = (value, indicatorType) => {
    if (!value || !value.value || !indicatorType) return null;
    const actualValue = value.value[indicatorType];
    if (actualValue === null || actualValue === undefined || actualValue === "") return null;
    
    if (indicatorType === "checkbox" && Array.isArray(actualValue)) {
      if (actualValue.length === 0) return null;
      return actualValue.join(", ");
    }
    return actualValue;
  };

  if (!valueIndicators) return <SkeletonList rows={3} />

  if (valueIndicators.length === 0) {
    return (
      <div className="bg-deco-background-green rounded-lg p-8 text-center border border-secondary-green">
        <FiBarChart2 className="mx-auto text-4xl text-primary-green mb-3" />
        <p className="text-gray-600">Aucune valeur enregistrée pour cet indicateur</p>
      </div>
    );
  }

  const collectivities = Object.values(
  valueIndicators.reduce((acc, value) => {
    const collectivityId = value.collectivity_id;
    const actionKey = value.action_id || 'no_action';
    
    if (!acc[collectivityId]) acc[collectivityId] = { collectivity_id: collectivityId, collectivity_name: value.collectivity_name, actions: {} };
    if (!acc[collectivityId].actions[actionKey]) acc[collectivityId].actions[actionKey] = { action_name: value.action_name || 'Sans action', situations: {} };
    acc[collectivityId].actions[actionKey].situations[value.situation] = value;
    return acc;
    }, {})
  ).map(coll => ({ ...coll, actions: Object.values(coll.actions) }));


  const situations = ['init', 'ref', 'prev', 'expost'];
  const situationLabels = { init: 'Initiale', ref: 'Référence', prev: 'Prévisionnel', expost: 'Ex-post' };

  return (
    <div className="space-y-4 card-shadow">
      <div className="flex items-center justify-between mb-4">
        <h2 className="text-lg font-semibold">Suivi des valeurs</h2>
        <span className="text-xs text-gray-500">
          {collectivities.length} collectivité{collectivities.length > 1 ? 's' : ''}
        </span>
      </div>

      <div className="space-y-3">
        {collectivities.map((collectivity) => (
          <div 
            key={collectivity.collectivity_id} 
            className="bg-white rounded-lg border border-gray-200 overflow-hidden"
          >
            {/* Header collectivité */}
            <div className="bg-primary-green/10 border-b border-primary-green/20 px-4 py-2">
              <h3 className="font-semibold text-sm text-primary-green">
                {collectivity.collectivity_name}
              </h3>
            </div>
            
            {/* Actions */}
            <div className="p-3 space-y-3">
              {collectivity.actions.map((action, idx) => (
                <div key={idx}>
                  <div className="flex items-center gap-2 mb-2">
                    <div className="w-1 h-4 bg-secondary-green rounded-full"></div>
                    <h4 className="text-xs font-semibold text-gray-800">{action.action_name}</h4>
                  </div>
                  
                  {/* Grille des situations - Plus compacte */}
                  <div className="grid grid-cols-4 gap-2">
                    {situations.map((situation) => {
                      const IndicatorValue = action.situations[situation];
                      const displayValue = IndicatorValue ? formatValue(IndicatorValue, IndicatorValue.indicator_type) : null;
                      
                      return (
                        <div 
                          key={situation} 
                          className={`rounded-lg p-2 border ${
                            displayValue
                              ? 'bg-deco-background-green border-secondary-green' 
                              : 'bg-gray-50 border-gray-200'
                          }`}
                        >
                          <div className="flex items-center justify-between mb-1">
                            <span className={`text-[10px] font-bold uppercase ${
                              displayValue ? 'text-primary-green' : 'text-gray-500'
                            }`}>
                              {situationLabels[situation]}
                            </span>
                            {IndicatorValue?.year && (
                              <span className="text-[9px] text-gray-500 bg-white px-1.5 py-0.5 rounded-full">
                                {IndicatorValue.year}
                              </span>
                            )}
                          </div>
                          
                          <div className={`text-lg font-bold ${
                            displayValue ? 'text-gray-900' : 'text-gray-400'
                          }`}>
                            {displayValue || "—"}
                            {displayValue && indicator.value_unit && indicator.value_type === "number" && (
                              <span className="text-xs font-normal text-gray-600 ml-0.5">
                                {indicator.value_unit}
                              </span>
                            )}
                          </div>
                          
                          {IndicatorValue?.source && (
                            <div className="text-[9px] text-gray-600 mt-1 truncate" title={IndicatorValue.source}>
                              📊 {IndicatorValue.source}
                            </div>
                          )}
                          
                          {IndicatorValue?.comment && (
                            <div className="text-[9px] text-gray-500 italic mt-0.5 truncate" title={IndicatorValue.comment}>
                              💬 {IndicatorValue.comment}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}