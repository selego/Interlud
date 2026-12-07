import React, { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import api from "@/services/api";
import toast from "react-hot-toast";
import Modal from "@/components/modal";
import { FiList, FiSettings, FiClock, FiArrowLeft, FiPlus, FiTrash2 } from "react-icons/fi";
import Select from "@/components/Select";
import History from "./history";
import Pagination from "@/components/pagination";
import DebounceInput from "@/components/debounceInput";
import { FORBIDDEN_CHARACTERS_HINT, ACTION_NAME_INVALID_CHARACTERS, ACTION_NAME_MAX_LENGTH, getActionNameError } from "@/utils/fileName";

export default function Settings({ action: initialAction, onSave }) {
  const navigate = useNavigate();
  const [activeTab, setActiveTab] = useState("settings");
  const [action, setAction] = useState(initialAction);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    setAction(initialAction);
  }, [initialAction]);

  const handleUpdate = async (key, value) => {
    const updatedAction = { ...action, [key]: value };
    setAction(updatedAction);
    
    try {
      setIsSaving(true);
      const { ok, code } = await api.put(`/action/${action._id}`, updatedAction);
      if (!ok) return toast.error(code || "Une erreur est survenue");
      toast.success("Sauvegardé");
    } catch (error) {
      toast.error(error?.code || "Une erreur est survenue");
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="min-h-screen p-8">
    <div className="max-w-7xl mx-auto">
      <div className="mb-6">
        <div className="flex items-center gap-2 text-sm text-gray-600 mb-4">
          <button 
            onClick={() => navigate('/actions')} 
            className="hover:text-primary-green transition-colors"
          >
            Actions
          </button>
          <span>/</span>
          <button 
            onClick={() => navigate(`/actions/${action._id}/dashboard`)} 
            className="hover:text-primary-green transition-colors truncate max-w-[150px]"
          >
            {action.name}
          </button>
          <span>/</span>
          <span className="text-gray-900 font-medium">Paramètres</span>
        </div>
        
        <div className="flex items-center gap-3">
          <button
            onClick={() => navigate(-1)}
            className="p-2 rounded-full hover:bg-gray-100 text-gray-600 hover:text-primary-green transition-colors"
            aria-label="Revenir à la page précédente"
          >
            <FiArrowLeft size={18} />
          </button>
          <h1 className="text-3xl font-bold text-gray-900">{action.name}</h1>
          {isSaving && (
            <div className="flex items-center gap-2 text-sm text-gray-500 ml-4">
              <div className="w-4 h-4 border-2 border-gray-300 border-t-primary-green rounded-full animate-spin"></div>
              <span>Sauvegarde...</span>
            </div>
          )}
        </div>
      </div>

      <div className="flex mb-6">
        <button
          className={`px-6 py-3 text-sm font-semibold transition-all flex items-center gap-2 ${
            activeTab === "settings" ? "text-primary-green border-b-2 border-primary-green" : "text-gray-500 hover:text-primary-green border-b-2 border-transparent"
          }`}
          onClick={() => setActiveTab("settings")}
        >
          <FiSettings size={16} />
          Paramètres de l'Action
        </button>
        <button
          className={`px-6 py-3 text-sm font-semibold transition-all flex items-center gap-2 ${
            activeTab === "history" ? "text-primary-green border-b-2 border-primary-green" : "text-gray-500 hover:text-primary-green border-b-2 border-transparent"
          }`}
          onClick={() => setActiveTab("history")}
        >
          <FiClock size={16} />
          Historique de l'Action
        </button>

        {/* <button
          className={`px-6 py-3 text-sm font-semibold transition-all flex items-center gap-2 ${
            activeTab === "indicators" ? "text-primary-green border-b-2 border-primary-green" : "text-gray-500 hover:text-primary-green border-b-2 border-transparent"
          }`}
          onClick={() => setActiveTab("indicators")}
        >
          <FiList size={16} />
          Liste des Indicateurs
        </button> */}
      </div>



      {activeTab === "indicators" && <IndicatorsTab action={action} />}
      {activeTab === "settings" && ( <ActionSettingsTab action={action} onUpdate={handleUpdate} onActionUpdate={(updatedAction) => { setAction(updatedAction); if (onSave) onSave(); }} />)}
      {activeTab === "history" && <History action={action} onSave={onSave} />}
    </div>
    </div>
  )
}

function IndicatorsTab({ action }) {
  const [indicatorValues, setIndicatorValues] = useState([]);
  const [indicators, setIndicators] = useState([]);
  const [filters, setFilters] = useState({ page: 0, limit: 10 });
  const [total, setTotal] = useState(0);

  const fetchIndicatorValues = async () => {
    try {
      const { ok, data, code } = await api.post(`/indicator_value/search`, { action_id: action._id, limit: 10000 });
      if (!ok) return toast.error(code || "Une erreur est survenue");
      setIndicatorValues(data);
    } catch (error) {
      toast.error("Une erreur est survenue");
    }
  };

  const fetchIndicators = async () => {
    try {
      const ids = [...new Set(indicatorValues.map((v) => v.indicator_id))];
      const { ok, data, code, total } = await api.post(`/indicator/search`, { _id: { $in: ids }, page: filters.page, limit: filters.limit });
      if (!ok) return toast.error(code || "Une erreur est survenue");
      setIndicators(data);
      setTotal(total !== undefined ? total : ids.length);
    } catch (error) {
      toast.error("Une erreur est survenue");
    }
  };

  useEffect(() => {
    fetchIndicatorValues();
  }, [action]);

  useEffect(() => {
    if (indicatorValues.length > 0) fetchIndicators();
  }, [indicatorValues, filters]);

  return (
    <div className="p-8 card-shadow">
      <div className="flex justify-between items-center mb-6">
        <div>
          <h2 className="text-xl font-semibold text-gray-900">Indicateurs</h2>
          <p className="text-sm text-gray-600 mt-1">Liste des indicateurs associés à cette action</p>
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full">
          <thead className="bg-gray-50">
            <tr>
              <th className="px-6 py-3 text-left text-xs font-semibold text-gray-700 uppercase tracking-wider">Nom</th>
              <th className="px-6 py-3 text-left text-xs font-semibold text-gray-700 uppercase tracking-wider">Unité</th>
              <th className="px-6 py-3 text-left text-xs font-semibold text-gray-700 uppercase tracking-wider">Type</th>
              <th className="px-6 py-3 text-left text-xs font-semibold text-gray-700 uppercase tracking-wider">Catégorie</th>
            </tr>
          </thead>
          <tbody className="bg-white divide-y divide-gray-200">
            {indicators.map((indicator) => (
              <tr key={indicator._id} className="hover:bg-gray-50 transition-colors">
                <td className="px-6 py-4 text-sm font-medium text-gray-900 truncate max-w-[500px]">{indicator.name}</td>
                <td className="px-6 py-4 text-sm text-gray-600">{indicator.value_unit || "-"}</td>
                <td className="px-6 py-4 text-sm text-gray-600">{indicator.value_type || "-"}</td>
                <td className="px-6 py-4 text-sm text-gray-600">{indicator.indicator_category_name || "-"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <Pagination 
        total={total} 
        per_page={filters.limit} 
        currentPage={filters.page + 1} 
        onNext={() => setFilters({ ...filters, page: filters.page + 1 })} 
        onPrevious={() => setFilters({ ...filters, page: filters.page - 1 })}
      />

    </div>
  );
}

function ActionSettingsTab({ action, onUpdate, onActionUpdate }) {
  const navigate = useNavigate();
  const [isDeleting, setIsDeleting] = useState(false);
  const [deleteLoadingSeconds, setDeleteLoadingSeconds] = useState(0);
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);
  const [nameError, setNameError] = useState("");
  const [isAddPrevModalOpen, setIsAddPrevModalOpen] = useState(false);
  const [newPrevYear, setNewPrevYear] = useState("");
  const [isAddingPrev, setIsAddingPrev] = useState(false);
  const [prevLoadingSeconds, setPrevLoadingSeconds] = useState(0);
  const [isAddExpostModalOpen, setIsAddExpostModalOpen] = useState(false);
  const [newExpostYear, setNewExpostYear] = useState("");
  const [isAddingExpost, setIsAddingExpost] = useState(false);
  const [expostLoadingSeconds, setExpostLoadingSeconds] = useState(0);
  const [yearToRemovePrev, setYearToRemovePrev] = useState(null);
  const [isRemovingPrev, setIsRemovingPrev] = useState(false);
  const [removePrevLoadingSeconds, setRemovePrevLoadingSeconds] = useState(0);
  const [yearToRemoveExpost, setYearToRemoveExpost] = useState(null);
  const [isRemovingExpost, setIsRemovingExpost] = useState(false);
  const [removeExpostLoadingSeconds, setRemoveExpostLoadingSeconds] = useState(0);

  useEffect(() => {
    if (!isDeleting) { setDeleteLoadingSeconds(0); return; }
    const interval = setInterval(() => setDeleteLoadingSeconds((s) => s + 1), 1000);
    // Le navigateur demande confirmation avant de fermer ou recharger l'onglet pendant la suppression
    const preventUnload = (e) => { e.preventDefault(); e.returnValue = ""; };
    window.addEventListener("beforeunload", preventUnload);
    return () => {
      clearInterval(interval);
      window.removeEventListener("beforeunload", preventUnload);
    };
  }, [isDeleting]);

  useEffect(() => {
    if (!isAddingPrev) { setPrevLoadingSeconds(0); return; }
    const interval = setInterval(() => setPrevLoadingSeconds((s) => s + 1), 1000);
    return () => clearInterval(interval);
  }, [isAddingPrev]);

  useEffect(() => {
    if (!isAddingExpost) { setExpostLoadingSeconds(0); return; }
    const interval = setInterval(() => setExpostLoadingSeconds((s) => s + 1), 1000);
    return () => clearInterval(interval);
  }, [isAddingExpost]);

  useEffect(() => {
    if (!isRemovingPrev) { setRemovePrevLoadingSeconds(0); return; }
    const interval = setInterval(() => setRemovePrevLoadingSeconds((s) => s + 1), 1000);
    return () => clearInterval(interval);
  }, [isRemovingPrev]);

  useEffect(() => {
    if (!isRemovingExpost) { setRemoveExpostLoadingSeconds(0); return; }
    const interval = setInterval(() => setRemoveExpostLoadingSeconds((s) => s + 1), 1000);
    return () => clearInterval(interval);
  }, [isRemovingExpost]);

  const handleDelete = async () => {
    try {
      setIsDeleting(true);
      const { ok, code } = await api.delete(`/action/${action._id}`);
      if (!ok) return toast.error(code || "Une erreur est survenue");
      toast.success("Action supprimée");
      navigate('/actions');
    } catch (error) {
      toast.error(error?.code || "Une erreur est survenue");
    } finally {
      setIsDeleting(false);
    }
  };

  const addPrevisionnel = async () => {
    if (!newPrevYear) return toast.error("Veuillez sélectionner une année");
    const existingYears = (action.exel_files_prev || []).map(f => f.year_prev);
    if (existingYears.includes(parseInt(newPrevYear))) return toast.error("Cette année existe déjà");

    try {
      setIsAddingPrev(true);
      const { ok, data, code } = await api.post("/action/add_year_previsionnel", { action_id: action._id, year_prev: parseInt(newPrevYear) });
      if (code === ACTION_NAME_INVALID_CHARACTERS) setNameError(`${code}. Renommez l'action pour ajouter une année.`);
      if (!ok) return toast.error(code || "Une erreur est survenue");
      toast.success("Situation prévisionnelle ajoutée");
      setIsAddPrevModalOpen(false);
      setNewPrevYear("");
      if (onActionUpdate) onActionUpdate(data);
    } catch (error) {
      toast.error(error.message || "Une erreur est survenue");
    } finally {
      setIsAddingPrev(false);
    }
  };

  const addExpost = async () => {
    if (!newExpostYear) return toast.error("Veuillez sélectionner une année");
    const existingYears = (action.excel_files_expost || []).map(f => f.year_expost);
    if (existingYears.includes(parseInt(newExpostYear))) return toast.error("Cette année existe déjà");

    try {
      setIsAddingExpost(true);
      const { ok, data, code } = await api.post("/action/add_year_expost", { action_id: action._id, year_expost: parseInt(newExpostYear) });
      if (code === ACTION_NAME_INVALID_CHARACTERS) setNameError(`${code}. Renommez l'action pour ajouter une année.`);
      if (!ok) return toast.error(code || "Une erreur est survenue");
      toast.success("Situation ex-post ajoutée");
      setIsAddExpostModalOpen(false);
      setNewExpostYear("");
      if (onActionUpdate) onActionUpdate(data);
    } catch (error) {
      toast.error(error.message || "Une erreur est survenue");
    } finally {
      setIsAddingExpost(false);
    }
  };

  const confirmRemovePrev = async () => {
    if (!yearToRemovePrev) return;
    try {
      setIsRemovingPrev(true);
      const { ok, data, code } = await api.post("/action/remove_year_previsionnel", { action_id: action._id, year_prev: yearToRemovePrev });
      if (!ok) return toast.error(code || "Une erreur est survenue");
      toast.success("Année prévisionnelle supprimée");
      setYearToRemovePrev(null);
      if (onActionUpdate) onActionUpdate(data);
    } catch (error) {
      toast.error(error.message || "Une erreur est survenue");
    } finally {
      setIsRemovingPrev(false);
    }
  };

  const confirmRemoveExpost = async () => {
    if (!yearToRemoveExpost) return;
    try {
      setIsRemovingExpost(true);
      const { ok, data, code } = await api.post("/action/remove_year_expost", { action_id: action._id, year_expost: yearToRemoveExpost });
      if (!ok) return toast.error(code || "Une erreur est survenue");
      toast.success("Année ex-post supprimée");
      setYearToRemoveExpost(null);
      if (onActionUpdate) onActionUpdate(data);
    } catch (error) {
      toast.error(error.message || "Une erreur est survenue");
    } finally {
      setIsRemovingExpost(false);
    }
  };


  return (
    <div className="card-shadow">
      <div className="flex items-start justify-between gap-4 p-6">
        <div>
          <h1 className="text-2xl md:text-3xl font-bold tracking-tight">Détails de l'action</h1>
          <p className="text-gray-500 mt-1">Gère les informations, l'avancement et le contexte de l'action.</p>
        </div>
      </div>

      <div className="pt-6 mt-6 border-t border-light-border px-6">
        <h2 className="text-lg font-semibold mb-4">Informations générales</h2>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="md:col-span-2">
            <label className="block text-sm font-semibold mb-2">Nom de l'action</label>
            <DebounceInput
              type="text"
              value={action.name || ""}
              // L'erreur suit la valeur saisie (onChange n'est appelé que si elle diffère du nom enregistré)
              onInput={(e) => setNameError(e.target.value === (action.name || "") ? "" : getActionNameError(e.target.value))}
              onChange={(e) => {
                if (getActionNameError(e.target.value)) return;
                onUpdate("name", e.target.value);
              }}
              maxLength={ACTION_NAME_MAX_LENGTH}
              aria-invalid={!!nameError}
              aria-describedby={nameError ? "action-name-hint action-name-error" : "action-name-hint"}
              className={`w-full input-primary ${nameError ? "!border-red-500" : ""}`}
            />
            <p id="action-name-hint" className="mt-1 text-xs text-gray-500">{FORBIDDEN_CHARACTERS_HINT}</p>
            {nameError && <p id="action-name-error" role="alert" className="mt-1 text-xs text-red-600">{nameError}</p>}
          </div>
          <div>
            <label className="block text-sm font-semibold mb-2">Priorité</label>
            <Select
              value={action.priority || ""}
              onChange={(value) => onUpdate("priority", value)}
              options={[
                { value: "", label: "Sélectionner" },
                { value: "high", label: "Haute" },
                { value: "medium", label: "Moyenne" },
                { value: "low", label: "Basse" }
              ]}
            />
          </div>
          <div>
            <label className="block text-sm font-semibold mb-2">Statut</label>
            <Select
              value={action.status}
              onChange={(value) => onUpdate("status", value)}
              options={[
                { value: "no_status", label: "Pas de statut" },
                { value: "upcoming", label: "À venir" },
                { value: "in_progress", label: "En cours" },
                { value: "blocked", label: "À l'arrêt" },
                { value: "completed", label: "Complété" }
              ]}
            />
          </div>
          <div className="md:col-span-3">
            <label className="flex items-start gap-3 cursor-pointer">
              <input
                type="checkbox"
                checked={Boolean(action.is_draft)}
                onChange={(e) => onUpdate("is_draft", e.target.checked)}
                className="mt-0.5 w-4 h-4 rounded border-gray-300 text-primary-green focus:ring-primary-green cursor-pointer"
              />
              <span className="text-sm text-gray-700">
                <span className="font-semibold">Fiche brouillon / test</span>
                <span className="block text-xs text-gray-500">Exclue des calculs globaux de la collectivité (émissions et gains agrégés).</span>
              </span>
            </label>
          </div>
          {action.status === "blocked" ? (
            <div className="md:col-span-2">
              <label className="block text-sm font-semibold mb-2">Raison de blocage</label>
              <DebounceInput
                type="text"
                value={action.blocked_reason || ""}
                onChange={(e) => onUpdate("blocked_reason", e.target.value)}
                className="w-full input-primary"
              />
            </div>
          ) : null}
          <div className="md:col-span-3">
            <label className="block text-sm font-semibold mb-2">Taux de remplissage</label>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              {[
                { key: "completion_init", label: "Initiale" },
                { key: "completion_ref", label: "Référence" },
                { key: "completion_prev", label: "Prévisionnelle" },
                { key: "completion_expost", label: "Ex-post" },
              ].map((s) => (
                <div key={s.key} className="border rounded-xl p-3 bg-gray-50">
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-xs font-medium text-gray-600">{s.label}</span>
                    <span className="text-sm font-semibold">{action[s.key] ?? 0}%</span>
                  </div>
                  <div className="w-full h-1.5 bg-gray-200 rounded-full overflow-hidden">
                    <div className="h-full bg-primary-green rounded-full" style={{ width: `${action[s.key] ?? 0}%` }} />
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      <div className="pt-6 mt-6 border-t border-light-border px-6">
        <h2 className="text-lg font-semibold mb-4">Type et référence</h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {/* <div>
            <label className="block text-sm font-semibold mb-2">Type</label>
            <div className="w-full input-primary bg-gray-50">
              {action.type || "Aucun type"}
            </div>
          </div> */}
          <div>
            <label className="block text-sm font-semibold mb-2">Action parente liée</label>
            <div className="w-full input-primary bg-gray-50">
              {action.action_parent_name || "Aucune action"}
            </div>
          </div>
        </div>
{/* 
        <div className="flex items-center justify-between border rounded-xl p-4 bg-gray-50 mt-4">
          <label className="flex items-center gap-3">
            <input
              type="checkbox"
              checked={action.is_subsidized_by_program || false}
              onChange={(e) => onUpdate("is_subsidized_by_program", e.target.checked)}
              className="w-4 h-4"
            />
            <span className="text-sm font-medium text-gray-800">Subventionné par le programme</span>
          </label>
        </div> */}
      </div>

      <div className="pt-6 mt-6 border-t border-light-border px-6">
        <h2 className="text-lg font-semibold mb-4">Situations</h2>
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4 mb-4">
          <div>
            <label className="block text-sm font-semibold mb-2">Année initiale</label>
            <div className="w-full input-primary bg-gray-50">{action.year_init || "-"}</div>
          </div>
          <div>
            <label className="block text-sm font-semibold mb-2">Années référence</label>
            {(() => {
              const refYears = [...new Set([
                ...(action.exel_files_prev || []).map(f => f.year_ref),
                ...(action.excel_files_expost || []).map(f => f.year_ref),
              ].filter(Boolean))].sort((a, b) => a - b);
              return refYears.length > 0 ? (
                <div className="flex flex-wrap gap-2">
                  {refYears.map((year) => (
                    <span key={year} className="px-3 py-2 bg-gray-100 border rounded-lg text-sm font-medium">{year}</span>
                  ))}
                </div>
              ) : (
                <div className="w-full input-primary bg-gray-50">{action.year_ref || "-"}</div>
              );
            })()}
          </div>
        </div>
        <div className="mb-4">
          <div className="flex items-center justify-between mb-2">
            <label className="block text-sm font-semibold">Années ex-post</label>
            <button
              onClick={() => setIsAddExpostModalOpen(true)}
              className="text-sm text-primary-green hover:underline flex items-center gap-1"
            >
              <FiPlus size={14} />
              Ajouter
            </button>
          </div>
          {(action.excel_files_expost || []).map(f => f.year_expost).sort((a, b) => a - b).length === 0 ? (
            <div className="w-full input-primary bg-gray-50 text-gray-400">Aucune année ex-post</div>
          ) : (
            <div className="flex flex-wrap gap-2">
              {(action.excel_files_expost || []).map(f => f.year_expost).sort((a, b) => a - b).map((year) => (
                <span key={year} className="px-3 py-2 bg-gray-100 border rounded-lg text-sm font-medium flex items-center gap-2">
                  {year}
                  <button
                    onClick={() => setYearToRemoveExpost(year)}
                    className="text-gray-400 hover:text-red-600 transition-colors"
                    aria-label={`Supprimer l'année ${year}`}
                  >
                    <FiTrash2 size={14} />
                  </button>
                </span>
              ))}
            </div>
          )}
        </div>
        <div>
          <div className="flex items-center justify-between mb-2">
            <label className="block text-sm font-semibold">Années prévisionnelles</label>
            <button
              onClick={() => setIsAddPrevModalOpen(true)}
              className="text-sm text-primary-green hover:underline flex items-center gap-1"
            >
              <FiPlus size={14} />
              Ajouter
            </button>
          </div>
          {(action.exel_files_prev || []).map(f => f.year_prev).sort((a, b) => a - b).length === 0 ? (
            <div className="w-full input-primary bg-gray-50 text-gray-400">Aucune année prévisionnelle</div>
          ) : (
            <div className="flex flex-wrap gap-2">
              {(action.exel_files_prev || []).map(f => f.year_prev).sort((a, b) => a - b).map((year) => (
                <span key={year} className="px-3 py-2 bg-gray-100 border rounded-lg text-sm font-medium flex items-center gap-2">
                  {year}
                  {(action.exel_files_prev || []).length > 1 && (
                    <button
                      onClick={() => setYearToRemovePrev(year)}
                      className="text-gray-400 hover:text-red-600 transition-colors"
                      aria-label={`Supprimer l'année ${year}`}
                    >
                      <FiTrash2 size={14} />
                    </button>
                  )}
                </span>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="pt-6 mt-6 border-t border-light-border px-6">
        <h2 className="text-lg font-semibold mb-4">Collectivité et calendrier</h2>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div>
            <label className="block text-sm font-semibold mb-2">Collectivité</label>
            <div className="w-full input-primary bg-gray-50">
              {action.collectivity_name || "Aucune collectivité"}
            </div>
          </div>
          <div>
            <label className="block text-sm font-semibold mb-2">Date de début</label>
            <DebounceInput
              type="date"
              value={action.date_start ? new Date(action.date_start).toISOString().split('T')[0] : ""}
              onChange={(e) => onUpdate("date_start", e.target.value)}
              className="w-full input-primary"
            />
          </div>
          <div>
            <label className="block text-sm font-semibold mb-2">Date de fin</label>
            <DebounceInput
              type="date"
              value={action.date_end ? new Date(action.date_end).toISOString().split('T')[0] : ""}
              onChange={(e) => onUpdate("date_end", e.target.value)}
              className="w-full input-primary"
            />
          </div>
        </div>
      </div>

      <div className="pt-6 mt-6 border-t border-light-border px-6">
        <h2 className="text-lg font-semibold mb-4">Responsables et partenaires</h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-sm font-semibold mb-2">Pilote</label>
            <Select
              value={action.pilote || ""}
              onChange={(value) => onUpdate("pilote", value)}
              options={[
                { value: "", label: "Sélectionner" },
                { value: "epci", label: "Acteur public" },
                { value: "acteur_economique", label: "Acteur économique" },
                { value: "autres", label: "Autres" }
              ]}
            />
          </div>
          <div>
            <label className="block text-sm font-semibold mb-2">Nom du pilote</label>
            <DebounceInput
              type="text"
              value={action.pilote_description || ""}
              onChange={(e) => onUpdate("pilote_description", e.target.value)}
              className="w-full input-primary"
            />
          </div>
          <div>
            <label className="block text-sm font-semibold mb-2">Partenaires</label>
            <Select
              value={action.partners || ""}
              onChange={(value) => onUpdate("partners", value)}
              options={[
                { value: "", label: "Sélectionner" },
                { value: "epci", label: "Acteur public" },
                { value: "acteur_economique", label: "Acteur économique" },
                { value: "autres", label: "Autres" }
              ]}
            />
          </div>
          <div>
            <label className="block text-sm font-semibold mb-2">Nom des partenaires</label>
            <DebounceInput
              type="text"
              value={action.partners_description || ""}
              onChange={(e) => onUpdate("partners_description", e.target.value)}
              className="w-full input-primary"
            />
          </div>
        </div>
      </div>

      <div className="pt-6 mt-6 border-t border-light-border px-6">
        <h2 className="text-lg font-semibold mb-4">Budget</h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-sm font-semibold mb-2">Coûts budget</label>
            <DebounceInput
              type="number"
              value={action.budget_costs || ""}
              onChange={(e) => onUpdate("budget_costs", e.target.value)}
              className="w-full input-primary"
            />
          </div>
          <div>
            <label className="block text-sm font-semibold mb-2">Commentaire du budget</label>
            <DebounceInput
              type="text"
              value={action.budget_description || ""}
              onChange={(e) => onUpdate("budget_description", e.target.value)}
              className="w-full input-primary"
            />
          </div>
          <div>
            <label className="block text-sm font-semibold mb-2">Aide financière</label>
            <DebounceInput
              type="number"
              value={action.financial_aid || ""}
              onChange={(e) => onUpdate("financial_aid", e.target.value)}
              className="w-full input-primary"
            />
          </div>
          <div>
            <label className="block text-sm font-semibold mb-2">Commentaire aide financière</label>
            <DebounceInput
              type="text"
              value={action.financial_aid_description || ""}
              onChange={(e) => onUpdate("financial_aid_description", e.target.value)}
              className="w-full input-primary"
            />
          </div>
        </div>
      </div>

      <div className="pt-6 mt-6 border-t border-light-border px-6">
        <h2 className="text-lg font-semibold mb-4">Contenu et suivi</h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-sm font-semibold mb-2">Initiatives liées</label>
            <DebounceInput
              type="textarea"
              rows="4"
              value={action.related_initiatives || ""}
              onChange={(e) => onUpdate("related_initiatives", e.target.value)}
              className="w-full input-primary rounded-lg"
            />
          </div>
          <div>
            <label className="block text-sm font-semibold mb-2">Description des étapes</label>
            <DebounceInput
              type="textarea"
              rows="4"
              value={action.step_description || ""}
              onChange={(e) => onUpdate("step_description", e.target.value)}
              className="w-full input-primary rounded-lg"
            />
          </div>
        </div>
        <div className="mt-4">
          <label className="block text-sm font-semibold mb-2">Description</label>
          <DebounceInput
            type="textarea"
            value={action.description || ""}
            onChange={(e) => onUpdate("description", e.target.value)}
            rows="4"
            className="w-full input-primary rounded-lg"
          />
        </div>
        <div className="mt-4 pb-6">
          <label className="block text-sm font-semibold mb-2">Commentaire</label>
          <DebounceInput
            type="textarea"
            value={action.comment || ""}
            onChange={(e) => onUpdate("comment", e.target.value)}
            rows="4"
            className="w-full input-primary rounded-lg"
          />
        </div>
      </div>

      <div className="pt-6 mt-6 border-t border-light-border px-6 pb-6">
        <h2 className="text-lg font-semibold mb-4 text-red-600">Zone de danger</h2>
        <div className="bg-red-50 border border-red-200 rounded-lg p-4 flex items-center justify-between">
          <div>
            <h3 className="font-medium text-red-800">Supprimer l'action</h3>
            <p className="text-sm text-red-600 mt-1">Cette action est irréversible. Toutes les données de base et Parc types associées seront perdues.</p>
          </div>
          <button
            onClick={() => setIsDeleteModalOpen(true)}
            disabled={isDeleting}
            className="px-4 py-2 bg-white border border-red-200 text-red-600 rounded-lg hover:bg-red-50 hover:border-red-300 transition-colors text-sm font-medium disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {isDeleting ? "Suppression..." : "Supprimer"}
          </button>
        </div>
      </div>

      <Modal isOpen={isDeleteModalOpen} onClose={() => { if (!isDeleting) setIsDeleteModalOpen(false); }} className="max-w-md">
        <div className="p-6">
          <h2 className="text-xl font-bold text-gray-800 mb-6">Supprimer l'action</h2>
          {isDeleting ? (
            <div className="flex flex-col items-center justify-center py-10 gap-5">
              <div className="relative w-16 h-16">
                <div className="absolute inset-0 rounded-full border-4 border-gray-200"></div>
                <div className="absolute inset-0 rounded-full border-4 border-red-500 border-t-transparent animate-spin"></div>
              </div>
              <div className="text-center">
                <p className="text-lg font-semibold text-gray-800 mb-1">Suppression en cours...</p>
                <p className="text-sm text-gray-500 mb-3">{deleteLoadingSeconds} s écoulées</p>
                <p className="text-xs text-gray-400">Ne quittez pas cette page : la suppression des fichiers Excel peut prendre une à deux minutes</p>
              </div>
            </div>
          ) : (
            <>
              <p className="text-sm text-gray-700 mb-6">
                Êtes-vous sûr de vouloir supprimer l'action <span className="font-semibold">{action.name}</span> ? Toutes les données de base et Parc types associées seront perdues. Cette opération est irréversible.
              </p>
              <div className="flex justify-end gap-3">
                <button onClick={() => setIsDeleteModalOpen(false)} className="px-4 py-2 border border-gray-300 text-gray-700 rounded-lg hover:bg-gray-50 transition-colors text-sm font-medium">
                  Annuler
                </button>
                <button onClick={handleDelete} className="px-4 py-2 bg-red-600 text-white rounded-lg hover:bg-red-700 transition-colors text-sm font-medium">
                  Supprimer
                </button>
              </div>
            </>
          )}
        </div>
      </Modal>

      <Modal isOpen={isAddPrevModalOpen} onClose={() => { if (!isAddingPrev) setIsAddPrevModalOpen(false); }} className="max-w-md">
        <div className="p-6">
          <h2 className="text-xl font-bold text-gray-800 mb-6">Ajouter une situation prévisionnelle</h2>
          {isAddingPrev ? (
            <div className="flex flex-col items-center justify-center py-10 gap-5">
              <div className="relative w-16 h-16">
                <div className="absolute inset-0 rounded-full border-4 border-gray-200"></div>
                <div className="absolute inset-0 rounded-full border-4 border-primary-green border-t-transparent animate-spin"></div>
              </div>
              <div className="text-center">
                <p className="text-lg font-semibold text-gray-800 mb-1">Création en cours...</p>
                <p className="text-sm text-gray-500 mb-3">
                  {prevLoadingSeconds < 10
                    ? "Préparation des fichiers des indicateurs"
                    : prevLoadingSeconds < 25
                    ? "Préparation des moteurs de calcul"
                    : prevLoadingSeconds < 40
                    ? "Génerations des valeurs par défaut"
                    : prevLoadingSeconds < 60
                    ? "Application des valeurs par défaut"
                    : prevLoadingSeconds < 80
                    ? "Création du dashboard"
                    : prevLoadingSeconds < 100
                    ? "Finalisation de la création"
                    : prevLoadingSeconds < 120
                    ? "Finalisation et vérification des résultats"
                    : "Finalisation de la création"}
                </p>
                <p className="text-xs text-gray-400">
                  Cette opération peut prendre plusieurs minutes
                </p>
              </div>
            </div>
          ) : (
            <>
              <div className="mb-6">
                <label className="block text-sm font-semibold text-gray-700 mb-2">
                  Année prévisionnelle <span className="text-red-500">*</span>
                </label>
                <Select
                  options={Array.from({ length: 30 }, (_, i) => {
                    const year = new Date().getFullYear() + i;
                    return { value: year.toString(), label: year.toString() };
                  })}
                  value={newPrevYear}
                  onChange={(value) => setNewPrevYear(value)}
                  placeholder="Sélectionner une année"
                  constrained={true}
                />
              </div>
              <div className="flex justify-end gap-3">
                <button onClick={addPrevisionnel} className="button-primary">
                  Créer
                </button>
              </div>
            </>
          )}
        </div>
      </Modal>

      <Modal isOpen={isAddExpostModalOpen} onClose={() => { if (!isAddingExpost) setIsAddExpostModalOpen(false); }} className="max-w-md">
        <div className="p-6">
          <h2 className="text-xl font-bold text-gray-800 mb-6">Ajouter une situation ex-post</h2>
          {isAddingExpost ? (
            <div className="flex flex-col items-center justify-center py-10 gap-5">
              <div className="relative w-16 h-16">
                <div className="absolute inset-0 rounded-full border-4 border-gray-200"></div>
                <div className="absolute inset-0 rounded-full border-4 border-primary-green border-t-transparent animate-spin"></div>
              </div>
              <div className="text-center">
                <p className="text-lg font-semibold text-gray-800 mb-1">Création en cours...</p>
                <p className="text-sm text-gray-500 mb-3">
                  {expostLoadingSeconds < 10
                    ? "Préparation des fichiers des indicateurs"
                    : expostLoadingSeconds < 25
                    ? "Préparation des moteurs de calcul"
                    : expostLoadingSeconds < 40
                    ? "Génerations des valeurs par défaut"
                    : expostLoadingSeconds < 60
                    ? "Application des valeurs par défaut"
                    : expostLoadingSeconds < 80
                    ? "Création du dashboard"
                    : expostLoadingSeconds < 100
                    ? "Finalisation de la création"
                    : expostLoadingSeconds < 120
                    ? "Finalisation et vérification des résultats"
                    : "Finalisation de la création"}
                </p>
                <p className="text-xs text-gray-400">
                  Cette opération peut prendre plusieurs minutes
                </p>
              </div>
            </div>
          ) : (
            <>
              <div className="mb-6">
                <label className="block text-sm font-semibold text-gray-700 mb-2">
                  Année ex-post <span className="text-red-500">*</span>
                </label>
                <Select
                  options={Array.from({ length: 30 }, (_, i) => {
                    const year = new Date().getFullYear() + i;
                    return { value: year.toString(), label: year.toString() };
                  })}
                  value={newExpostYear}
                  onChange={(value) => setNewExpostYear(value)}
                  placeholder="Sélectionner une année"
                  constrained={true}
                />
              </div>
              <div className="flex justify-end gap-3">
                <button onClick={addExpost} className="button-primary">
                  Créer
                </button>
              </div>
            </>
          )}
        </div>
      </Modal>

      <Modal isOpen={yearToRemovePrev !== null} onClose={() => { if (!isRemovingPrev) setYearToRemovePrev(null); }} className="max-w-md">
        <div className="p-6">
          <h2 className="text-xl font-bold text-gray-800 mb-6">Supprimer une année prévisionnelle</h2>
          {isRemovingPrev ? (
            <div className="flex flex-col items-center justify-center py-10 gap-5">
              <div className="relative w-16 h-16">
                <div className="absolute inset-0 rounded-full border-4 border-gray-200"></div>
                <div className="absolute inset-0 rounded-full border-4 border-red-500 border-t-transparent animate-spin"></div>
              </div>
              <div className="text-center">
                <p className="text-lg font-semibold text-gray-800 mb-1">Suppression en cours...</p>
                <p className="text-sm text-gray-500 mb-3">
                  {removePrevLoadingSeconds < 10
                    ? "Suppression du fichier Excel"
                    : removePrevLoadingSeconds < 25
                    ? "Nettoyage du fichier d'agrégation"
                    : removePrevLoadingSeconds < 40
                    ? "Suppression des valeurs"
                    : removePrevLoadingSeconds < 60
                    ? "Recalcul de la complétion"
                    : "Finalisation de la suppression"}
                </p>
                <p className="text-xs text-gray-400">Cette opération peut prendre plusieurs minutes</p>
              </div>
            </div>
          ) : (
            <>
              <p className="text-sm text-gray-700 mb-6">
                Êtes-vous sûr de vouloir supprimer l'année prévisionnelle <span className="font-semibold">{yearToRemovePrev}</span> ? Les valeurs saisies seront perdues. Cette action est irréversible.
              </p>
              <div className="flex justify-end gap-3">
                <button onClick={() => setYearToRemovePrev(null)} className="px-4 py-2 border border-gray-300 text-gray-700 rounded-lg hover:bg-gray-50 transition-colors text-sm font-medium">
                  Annuler
                </button>
                <button onClick={confirmRemovePrev} className="px-4 py-2 bg-red-600 text-white rounded-lg hover:bg-red-700 transition-colors text-sm font-medium">
                  Supprimer
                </button>
              </div>
            </>
          )}
        </div>
      </Modal>

      <Modal isOpen={yearToRemoveExpost !== null} onClose={() => { if (!isRemovingExpost) setYearToRemoveExpost(null); }} className="max-w-md">
        <div className="p-6">
          <h2 className="text-xl font-bold text-gray-800 mb-6">Supprimer une année ex-post</h2>
          {isRemovingExpost ? (
            <div className="flex flex-col items-center justify-center py-10 gap-5">
              <div className="relative w-16 h-16">
                <div className="absolute inset-0 rounded-full border-4 border-gray-200"></div>
                <div className="absolute inset-0 rounded-full border-4 border-red-500 border-t-transparent animate-spin"></div>
              </div>
              <div className="text-center">
                <p className="text-lg font-semibold text-gray-800 mb-1">Suppression en cours...</p>
                <p className="text-sm text-gray-500 mb-3">
                  {removeExpostLoadingSeconds < 10
                    ? "Suppression du fichier Excel"
                    : removeExpostLoadingSeconds < 25
                    ? "Nettoyage du fichier d'agrégation"
                    : removeExpostLoadingSeconds < 40
                    ? "Suppression des valeurs"
                    : removeExpostLoadingSeconds < 60
                    ? "Recalcul de la complétion"
                    : "Finalisation de la suppression"}
                </p>
                <p className="text-xs text-gray-400">Cette opération peut prendre plusieurs minutes</p>
              </div>
            </div>
          ) : (
            <>
              <p className="text-sm text-gray-700 mb-6">
                Êtes-vous sûr de vouloir supprimer l'année ex-post <span className="font-semibold">{yearToRemoveExpost}</span> ? Les valeurs saisies seront perdues. Cette action est irréversible.
              </p>
              <div className="flex justify-end gap-3">
                <button onClick={() => setYearToRemoveExpost(null)} className="px-4 py-2 border border-gray-300 text-gray-700 rounded-lg hover:bg-gray-50 transition-colors text-sm font-medium">
                  Annuler
                </button>
                <button onClick={confirmRemoveExpost} className="px-4 py-2 bg-red-600 text-white rounded-lg hover:bg-red-700 transition-colors text-sm font-medium">
                  Supprimer
                </button>
              </div>
            </>
          )}
        </div>
      </Modal>
    </div>
  );
}
